import { body, fail, handler, num, ok, str } from "@/lib/server/http";
import { audit, requirePermission } from "@/lib/server/auth";
import { all, get, json, run, tx } from "@/lib/server/db";
import { queryTracks } from "@/lib/server/songs";
import { recomputeCanonical } from "@/lib/server/canonical";
import { normalizeText } from "@/lib/tracker";

const EDITABLE: Record<string, string> = {
  title: "title",
  artist: "artist",
  era_id: "era_id",
  tags: "tags",
  quality: "quality",
  availability: "availability",
  notes: "notes",
  duration_sec: "duration_sec",
  release_status: "release_status",
  selected_source: "selected_source",
  producers: "producers",
  features: "features",
  alt_titles: "alt_titles",
  recording_type: "recording_type",
  leak_date: "leak_date",
  file_date: "file_date",
  archived: "archived",
  audio_status: "audio_status",
};

export async function GET(request: Request) {
  return handler(async () => {
    await requirePermission("catalog.read");
    const url = new URL(request.url);
    const includeArchived = url.searchParams.get("archived") === "1";
    const result = queryTracks({
      q: url.searchParams.get("q") ?? undefined,
      era: url.searchParams.get("era") ?? undefined,
      audioStatus: url.searchParams.get("audioStatus") ?? undefined,
      quality: url.searchParams.get("quality") ?? undefined,
      sort: url.searchParams.get("sort") ?? "recent",
      allVersions: url.searchParams.get("allVersions") === "1",
      includeUnplayable: true,
      page: Number(url.searchParams.get("page")) || 1,
      limit: Math.min(Number(url.searchParams.get("limit")) || 50, 100),
    });
    const eras = all<{ id: number; name: string; slug: string }>("SELECT id, name, slug FROM eras ORDER BY sort_order, name");
    void includeArchived;
    return ok({ ...result, eras });
  });
}

export async function PATCH(request: Request) {
  return handler(async () => {
    const user = await requirePermission("catalog.write");
    const data = await body(request);
    const ids: number[] = Array.isArray(data.ids) ? data.ids.map(Number).filter(Number.isFinite) : [Number(data.id)].filter(Number.isFinite);
    const patch = (data.patch ?? {}) as Record<string, unknown>;
    const lock = data.lock !== false;
    if (!ids.length) return fail(400, "No song ids given.");
    const keys = Object.keys(patch).filter((k) => EDITABLE[k]);
    if (!keys.length) return fail(400, "No editable fields given.");

    tx(() => {
      for (const id of ids) {
        const existing = get<{ manual_overrides: string }>("SELECT manual_overrides FROM songs WHERE id = ?", [id]);
        if (!existing) continue;
        const overrides = json<Record<string, boolean>>(existing.manual_overrides, {});
        const sets: string[] = [];
        const params: unknown[] = [];
        for (const key of keys) {
          const column = EDITABLE[key];
          let value = patch[key];
          if (["tags", "producers", "features", "alt_titles"].includes(column)) value = JSON.stringify(value);
          if (["archived", "duration_sec", "era_id"].includes(column)) value = value === "" || value == null ? null : Number(value);
          if (column === "selected_source" && value) {
            run("UPDATE songs SET source_locked = 1 WHERE id = ?", [id]);
          }
          sets.push(`${column} = ?`);
          params.push(value ?? null);
          if (lock) overrides[key] = true;
        }
        sets.push("manual_overrides = ?", "updated_at = datetime('now')");
        params.push(JSON.stringify(overrides), id);
        run(`UPDATE songs SET ${sets.join(", ")} WHERE id = ?`, params);
      }
    });
    audit(user.id, "catalog.edit", ids.length === 1 ? `song:${ids[0]}` : `songs:${ids.length}`, JSON.stringify(patch).slice(0, 300));
    return ok({ ok: true, updated: ids.length });
  });
}

/** Actions that are not plain field edits. */
export async function POST(request: Request) {
  return handler(async () => {
    const user = await requirePermission("catalog.write");
    const data = await body(request);
    const action = str(data.action, 30);

    if (action === "create") {
      const title = str(data.title, 200).trim();
      const eraId = Number(data.eraId ?? data.era_id);
      if (!title) return fail(400, "Give the song a title.");
      const era = get<{ id: number; name: string }>("SELECT id, name FROM eras WHERE id = ?", [eraId]);
      if (!era) return fail(400, "Pick an era for the song.");
      const versionKey = (str(data.versionKey, 40) || "og").toLowerCase();
      const groupKey = `${normalizeText(era.name)}::${normalizeText(title)}`;
      const existing = get("SELECT 1 FROM songs WHERE group_key = ? AND version_key = ?", [groupKey, versionKey]);
      if (existing) return fail(409, "This song already exists in that era. Edit the existing row instead.");
      const list = (value: unknown) => JSON.stringify(String(value ?? "").split(",").map((v) => v.trim()).filter(Boolean));
      const info = run(
        `INSERT INTO songs (era_id, group_key, version_key, title, artist, producers, features, alt_titles, notes, tags,
          recording_type, quality, availability, release_status, duration_sec, leak_date, file_date, audio_status, is_canonical)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
        [
          era.id,
          groupKey,
          versionKey,
          title,
          str(data.artist, 120) || "Playboi Carti",
          list(data.producers),
          list(data.features),
          list(data.altTitles ?? data.alt_titles),
          str(data.notes, 4000),
          list(data.tags),
          str(data.recordingType, 60) || null,
          str(data.quality, 60) || null,
          str(data.availability, 60) || null,
          str(data.releaseStatus, 40) || "unreleased",
          data.durationSec === undefined || data.durationSec === "" ? null : Number(data.durationSec),
          str(data.leakDate, 20) || null,
          str(data.fileDate, 20) || null,
          str(data.audioStatus, 30) || "unavailable",
        ],
      );
      const id = Number(info.lastInsertRowid);
      recomputeCanonical([groupKey]);
      audit(user.id, "catalog.create", `song:${id}`, title);
      return ok({ ok: true, id });
    }

    if (action === "delete") {
      const id = Number(data.id);
      const song = get<{ id: number; title: string; group_key: string }>("SELECT id, title, group_key FROM songs WHERE id = ?", [id]);
      if (!song) return fail(404, "Song not found.");
      run("DELETE FROM songs WHERE id = ?", [id]);
      recomputeCanonical([song.group_key]);
      audit(user.id, "catalog.delete", `song:${id}`, song.title);
      return ok({ ok: true });
    }

    if (action === "delete-many") {
      const ids = Array.isArray(data.ids) ? data.ids.map(Number).filter(Number.isFinite) : [];
      if (!ids.length) return fail(400, "No song ids given.");
      const groups = new Set<string>();
      let deleted = 0;
      tx(() => {
        for (const id of ids) {
          const song = get<{ group_key: string }>("SELECT group_key FROM songs WHERE id = ?", [id]);
          if (!song) continue;
          groups.add(song.group_key);
          run("DELETE FROM songs WHERE id = ?", [id]);
          deleted += 1;
        }
      });
      recomputeCanonical([...groups]);
      audit(user.id, "catalog.delete", `songs:${deleted}`, ids.join(",").slice(0, 300));
      return ok({ ok: true, deleted });
    }

    if (action === "unlock") {
      const id = Number(data.id);
      run("UPDATE songs SET manual_overrides = '{}' WHERE id = ?", [id]);
      audit(user.id, "catalog.unlock", `song:${id}`);
      return ok({ ok: true });
    }

    if (action === "restore-source") {
      const id = Number(data.id);
      run("UPDATE songs SET manual_overrides = '{}', source_locked = 0 WHERE id = ?", [id]);
      audit(user.id, "catalog.restore", `song:${id}`);
      return ok({ ok: true });
    }

    if (action === "merge") {
      // Move all sources and user links from duplicate ids into the target.
      const targetId = Number(data.targetId);
      const sourceIds: number[] = Array.isArray(data.sourceIds) ? data.sourceIds.map(Number).filter((n) => Number.isFinite(n) && n !== targetId) : [];
      if (!targetId || !sourceIds.length) return fail(400, "Pick a target and at least one duplicate.");
      tx(() => {
        for (const sourceId of sourceIds) {
          const sources = all<{ id: number; source_url: string }>("SELECT id, source_url FROM song_sources WHERE song_id = ?", [sourceId]);
          for (const s of sources) {
            const exists = get("SELECT 1 FROM song_sources WHERE song_id = ? AND source_url = ?", [targetId, s.source_url]);
            if (exists) run("DELETE FROM song_sources WHERE id = ?", [s.id]);
            else run("UPDATE song_sources SET song_id = ? WHERE id = ?", [targetId, s.id]);
          }
          run("UPDATE OR IGNORE likes SET song_id = ? WHERE song_id = ?", [targetId, sourceId]);
          run("UPDATE OR IGNORE era_favorites SET era_id = era_favorites.era_id WHERE 0");
          run("UPDATE plays SET song_id = ? WHERE song_id = ?", [targetId, sourceId]);
          run("UPDATE OR IGNORE playlist_items SET song_id = ? WHERE song_id = ?", [targetId, sourceId]);
          run("UPDATE songs SET archived = 1, manual_overrides = '{\"mergedInto\":true}' WHERE id = ?", [sourceId]);
        }
      });
      recomputeCanonical();
      audit(user.id, "catalog.merge", `song:${targetId}`, `merged ${sourceIds.join(",")}`);
      return ok({ ok: true });
    }

    if (action === "verify-links") {
      const limit = Math.min(num(data.limit) ?? 25, 60);
      const rows = all<{ id: number; song_id: number; audio_url: string; tracker: string }>(
        "SELECT id, song_id, audio_url, tracker FROM song_sources WHERE audio_url IS NOT NULL AND (verify_status = 'unverified' OR verified_at < datetime('now', '-7 days')) ORDER BY verified_at ASC NULLS FIRST LIMIT ?",
        [limit],
      );
      let okCount = 0;
      let failCount = 0;
      await Promise.all(
        rows.map(async (row) => {
          let status = "broken";
          try {
            const res = await fetch(row.audio_url, {
              method: "GET",
              headers: { range: "bytes=0-1023", "user-agent": "CartiFM/1.0" },
              signal: AbortSignal.timeout(12_000),
            });
            const type = res.headers.get("content-type") ?? "";
            if (res.ok && (type.startsWith("audio") || type.includes("octet-stream"))) status = "ok";
            await res.body?.cancel();
          } catch {
            status = "broken";
          }
          run("UPDATE song_sources SET verify_status = ?, verified_at = datetime('now'), fail_count = CASE WHEN ? = 'broken' THEN fail_count + 1 ELSE 0 END WHERE id = ?", [
            status,
            status,
            row.id,
          ]);
          if (status === "ok") okCount++;
          else failCount++;
          const remaining = get<{ n: number }>(
            "SELECT COUNT(*) AS n FROM song_sources WHERE song_id = ? AND verify_status = 'ok'",
            [row.song_id],
          )?.n;
          const playableTotal = get<{ n: number }>("SELECT COUNT(*) AS n FROM song_sources WHERE song_id = ? AND audio_url IS NOT NULL", [row.song_id])?.n ?? 0;
          if (remaining === 0 && playableTotal > 0) run("UPDATE songs SET audio_status = 'broken' WHERE id = ?", [row.song_id]);
          else if ((remaining ?? 0) > 0) run("UPDATE songs SET audio_status = 'ready' WHERE id = ? AND audio_status = 'broken'", [row.song_id]);
        }),
      );
      audit(user.id, "catalog.verify-links", "sources", `ok=${okCount} failed=${failCount}`);
      return ok({ ok: true, checked: rows.length, verified: okCount, failed: failCount });
    }

    return fail(400, "Unknown action.");
  });
}
