import crypto from "node:crypto";
import {
  canonicalEraName,
  eraPeriod,
  ERA_DESCRIPTIONS,
  parseTracker,
  releaseStatusOf,
  slugify,
  type ParsedRecord,
  type TrackerId,
} from "@/lib/tracker";
import { all, get, json, run, tx } from "./db";

/**
 * Tracker synchronization.
 *
 * Rules implemented here (see docs/architecture.md):
 *  - both trackers are parsed independently, then merged on a normalized
 *    (era, base title, version, duration) identity;
 *  - a duplicate pair keeps one song row with two source rows;
 *  - the primary source is chosen pseudo-randomly, hashed from the song key so
 *    it stays stable across syncs, and falls back to the other source when the
 *    primary has no audio;
 *  - manual edits (locked fields) survive synchronization.
 */

const TRACKER_URLS = (): Record<TrackerId, string> => ({
  tracker1: `https://docs.google.com/spreadsheets/d/${process.env.TRACKER_1_ID ?? "1Irtfvymu26CShYowLMMfD-rM0o9CJqE6-BBSlYsAaF4"}/gviz/tq?tqx=out:csv&gid=${process.env.TRACKER_1_GID ?? "1962169030"}`,
  tracker2: `https://docs.google.com/spreadsheets/d/${process.env.TRACKER_2_ID ?? "1ivoRJskby8zykhH_szifY4a1HIQCTnVh6c2WfIfMbkM"}/gviz/tq?tqx=out:csv&gid=${process.env.TRACKER_2_GID ?? "0"}`,
});

const ACCENTS = ["#d9482b", "#c8a25a", "#7f9a86", "#8c6bb1", "#4f7fa6", "#b05c6e", "#9c7a4a", "#5f8f8a"];

export interface SyncResult {
  runId: number;
  status: "ok" | "error";
  added: number;
  updated: number;
  unchanged: number;
  archived: number;
  errors: string[];
  perTracker: Record<TrackerId, number>;
}

async function fetchCsv(url: string): Promise<string> {
  const res = await fetch(url, {
    headers: { "user-agent": "CartiFM/1.0 (+tracker sync)" },
    cache: "no-store",
    signal: AbortSignal.timeout(45_000),
  });
  if (!res.ok) throw new Error(`Tracker fetch failed (${res.status})`);
  const text = await res.text();
  if (!text || text.trim().startsWith("<!")) throw new Error("Tracker did not return CSV (sheet may be private)");
  return text;
}

export function chosenTrackerForKey(key: string): TrackerId {
  const digest = crypto.createHash("sha256").update(key).digest("hex");
  return parseInt(digest.slice(0, 2), 16) % 2 === 0 ? "tracker1" : "tracker2";
}

function trackersWithAudio(records: ParsedRecord[]): TrackerId[] {
  return [...new Set(records.filter((r) => r.playable).map((r) => r.tracker))];
}

function pickPrimary(records: ParsedRecord[], songKey: string): TrackerId | null {
  const available = trackersWithAudio(records);
  if (available.length === 0) return null;
  if (available.length === 1) return available[0];
  const preferred = chosenTrackerForKey(songKey);
  return available.includes(preferred) ? preferred : available[0];
}

function durationCompatible(a: number | null, b: number | null): boolean {
  if (a == null || b == null) return true;
  return Math.abs(a - b) <= 3;
}

function ensureEra(name: string, cache: Map<string, number>): number {
  const cached = cache.get(name);
  if (cached) return cached;
  const slug = slugify(name);
  const existing = get<{ id: number }>("SELECT id FROM eras WHERE slug = ?", [slug]);
  if (existing) {
    cache.set(name, existing.id);
    return existing.id;
  }
  const [start, end] = eraPeriod(name);
  const accent = ACCENTS[Math.abs(hashCode(name)) % ACCENTS.length];
  const info = run(
    `INSERT INTO eras (slug, name, description, period_start, period_end, accent, sort_order)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [slug, name, ERA_DESCRIPTIONS[name] ?? "", start, end, accent, start ? Number(start) : 9000],
  );
  const id = Number(info.lastInsertRowid);
  cache.set(name, id);
  return id;
}

function hashCode(value: string): number {
  let h = 0;
  for (let i = 0; i < value.length; i++) h = (Math.imul(31, h) + value.charCodeAt(i)) | 0;
  return h;
}

interface SongRow {
  id: number;
  manual_overrides: string;
  source_locked: number;
  selected_source: string | null;
  content_hash: string | null;
  archived: number;
}

export async function syncTrackers(trigger: "manual" | "auto" | "boot" = "manual"): Promise<SyncResult> {
  const started = run("INSERT INTO sync_runs (trigger, status) VALUES (?, 'running')", [trigger]);
  const runId = Number(started.lastInsertRowid);
  const errors: string[] = [];
  const counts = { added: 0, updated: 0, unchanged: 0, archived: 0 };
  const perTracker: Record<TrackerId, number> = { tracker1: 0, tracker2: 0 };

  try {
    const urls = TRACKER_URLS();
    const [csv1, csv2] = await Promise.allSettled([fetchCsv(urls.tracker1), fetchCsv(urls.tracker2)]);
    const records: ParsedRecord[] = [];

    if (csv1.status === "fulfilled") {
      const parsed = parseTracker(csv1.value, "tracker1");
      perTracker.tracker1 = parsed.length;
      records.push(...parsed);
    } else {
      errors.push(`Tracker 1: ${(csv1.reason as Error).message}`);
    }
    if (csv2.status === "fulfilled") {
      const parsed = parseTracker(csv2.value, "tracker2");
      perTracker.tracker2 = parsed.length;
      records.push(...parsed);
    } else {
      errors.push(`Tracker 2: ${(csv2.reason as Error).message}`);
    }
    if (records.length === 0) throw new Error("No tracker data could be read; nothing changed.");

    // Cross-tracker duplicate detection. A t2 record joins a t1 record when
    // era+title+version match and durations do not contradict each other.
    const merged = new Map<string, ParsedRecord[]>();
    for (const rec of records) {
      const key = `${rec.groupKey}||${rec.versionKey}`;
      const list = merged.get(key) ?? [];
      list.push(rec);
      merged.set(key, list);
    }

    const seenSongIds = new Set<number>();
    const eraCache = new Map<string, number>();

    tx(() => {
      for (const [songKey, group] of merged) {
        // Split a group when more than two copies exist across trackers and the
        // second tracker row is a different recording (duration mismatch).
        const byTracker = new Map<TrackerId, ParsedRecord[]>();
        for (const rec of group) {
          const list = byTracker.get(rec.tracker) ?? [];
          list.push(rec);
          byTracker.set(rec.tracker, list);
        }
        const clusters: ParsedRecord[][] = [];
        for (const [, list] of byTracker) {
          for (const rec of list) {
            // A second listing of the same recording from either tracker joins
            // the existing cluster; a contradicting duration means a different
            // recording and starts a new one.
            const cluster = clusters.find((c) => c.every((x) => durationCompatible(x.durationSec, rec.durationSec)));
            if (cluster) cluster.push(rec);
            else clusters.push([rec]);
          }
        }
        clusters.forEach((cluster, clusterIndex) => {
          upsertCluster(
            cluster,
            cluster[0].groupKey,
            cluster[0].versionKey,
            clusterIndex === 0 ? songKey : `${songKey}#${clusterIndex}`,
            eraCache,
            counts,
            seenSongIds,
          );
        });
      }

      // Archive songs that no longer appear anywhere in the trackers.
      const stale = all<{ id: number }>("SELECT id FROM songs WHERE archived = 0");
      for (const row of stale) {
        if (!seenSongIds.has(row.id)) {
          run("UPDATE songs SET archived = 1, updated_at = datetime('now') WHERE id = ?", [row.id]);
          counts.archived++;
        }
      }
    });

    const status = errors.length > 0 && counts.added === 0 && counts.updated === 0 ? "error" : "ok";
    run(
      `UPDATE sync_runs SET finished_at = datetime('now'), status = ?, added = ?, updated = ?, unchanged = ?, removed = ?, errors = ?,
       detail = ? WHERE id = ?`,
      [
        status,
        counts.added,
        counts.updated,
        counts.unchanged,
        counts.archived,
        JSON.stringify(errors),
        JSON.stringify(perTracker),
        runId,
      ],
    );
    run(
      `INSERT INTO tracker_state (key, value) VALUES ('last_sync', ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
      [new Date().toISOString()],
    );
    return { runId, status, added: counts.added, updated: counts.updated, unchanged: counts.unchanged, archived: counts.archived, errors, perTracker };
  } catch (error) {
    errors.push((error as Error).message);
    run(`UPDATE sync_runs SET finished_at = datetime('now'), status = 'error', errors = ? WHERE id = ?`, [
      JSON.stringify(errors),
      runId,
    ]);
    return { runId, status: "error", ...counts, errors, perTracker };
  }
}

function upsertCluster(
  cluster: ParsedRecord[],
  groupKey: string,
  versionKey: string,
  songKey: string,
  eraCache: Map<string, number>,
  counts: { added: number; updated: number; unchanged: number },
  seen: Set<number>,
) {
  const lead = cluster[0];
  const eraId = ensureEra(lead.eraName, eraCache);
  const existing = get<SongRow>(
    "SELECT id, manual_overrides, source_locked, selected_source, content_hash, archived FROM songs WHERE group_key = ? AND version_key = ?",
    [groupKey, versionKey],
  );

  const primary = existing
    ? existing.source_locked
      ? existing.selected_source
      : pickPrimary(cluster, songKey) ?? existing.selected_source
    : pickPrimary(cluster, songKey);

  const playableCount = cluster.filter((c) => c.playable).length;
  const audioStatus = playableCount > 0 ? "ready" : cluster.some((c) => c.links.length > 0) ? "external_only" : "unavailable";

  const producers = [...new Set(cluster.flatMap((c) => c.producers))];
  const features = [...new Set(cluster.flatMap((c) => c.features))];
  const altTitles = [...new Set(cluster.flatMap((c) => c.altTitles))];
  const tags = [...new Set(cluster.flatMap((c) => c.tags))];
  const notes = cluster.map((c) => c.notes).sort((a, b) => b.length - a.length)[0] ?? "";
  const durations = cluster.map((c) => c.durationSec).filter((d): d is number => d != null);
  const durationSec = durations.length ? durations[0] : null;
  const qualities = cluster.map((c) => c.quality).filter(Boolean) as string[];
  const quality = qualities.sort((a, b) => qualityRank(b) - qualityRank(a))[0] ?? null;
  const availability = (cluster.map((c) => c.availability).filter(Boolean) as string[]).sort((a, b) => availabilityRank(b) - availabilityRank(a))[0] ?? null;
  const leakDate = cluster.map((c) => c.leakDate).filter(Boolean).sort()[0] ?? null;
  const fileDate = cluster.map((c) => c.fileDate).filter(Boolean).sort()[0] ?? null;
  const versionLabel = cluster.map((c) => c.versionLabel).filter(Boolean)[0] ?? null;
  void versionLabel;
  const releaseStatus = releaseStatusOf(lead.recordingType ?? "", availability ?? "");
  const title = cluster.map((c) => c.title).sort((a, b) => a.length - b.length)[0] ?? "Untitled";
  const artist = cluster.map((c) => c.artist).find(Boolean) ?? "Playboi Carti";

  const contentHash = crypto
    .createHash("sha1")
    .update(JSON.stringify([title, tags, durationSec, quality, availability, notes.length, playableCount, versionLabel]))
    .digest("hex");

  let songId: number;
  if (!existing) {
    const info = run(
      `INSERT INTO songs (era_id, group_key, version_key, title, artist, producers, features, alt_titles, notes, tags,
        recording_type, quality, availability, release_status, duration_sec, leak_date, file_date, selected_source, audio_status, content_hash)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        eraId,
        groupKey,
        versionKey,
        title,
        artist,
        JSON.stringify(producers),
        JSON.stringify(features),
        JSON.stringify(altTitles),
        notes,
        JSON.stringify(tags),
        lead.recordingType,
        quality,
        availability,
        releaseStatus,
        durationSec,
        leakDate,
        fileDate,
        primary,
        audioStatus,
        contentHash,
      ],
    );
    songId = Number(info.lastInsertRowid);
    counts.added++;
  } else {
    songId = existing.id;
    const locked = json<Record<string, boolean>>(existing.manual_overrides, {});
    const updates: string[] = [];
    const params: unknown[] = [];
    const setField = (field: string, value: unknown) => {
      if (locked[field]) return;
      updates.push(`${field} = ?`);
      params.push(value);
    };
    setField("era_id", eraId);
    setField("title", title);
    setField("artist", artist);
    setField("producers", JSON.stringify(producers));
    setField("features", JSON.stringify(features));
    setField("alt_titles", JSON.stringify(altTitles));
    setField("notes", notes);
    setField("tags", JSON.stringify(tags));
    setField("recording_type", lead.recordingType);
    setField("quality", quality);
    setField("availability", availability);
    setField("release_status", releaseStatus);
    setField("duration_sec", durationSec);
    setField("leak_date", leakDate);
    setField("file_date", fileDate);
    setField("selected_source", primary);
    setField("audio_status", audioStatus);
    updates.push("content_hash = ?", "archived = 0", "updated_at = datetime('now')");
    params.push(contentHash);
    params.push(songId);
    if (existing.content_hash === contentHash && !existing.archived) {
      counts.unchanged++;
    } else {
      counts.updated++;
    }
    run(`UPDATE songs SET ${updates.join(", ")} WHERE id = ?`, params);
  }

  seen.add(songId);
  for (const rec of cluster) {
    for (const url of rec.links) {
      const audio = rec.audioUrl && url === rec.links.find((l) => rec.audioUrl) ? rec.audioUrl : resolveForRecord(url);
      run(
        `INSERT INTO song_sources (song_id, tracker, source_url, audio_url, quality, availability, duration_sec)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(song_id, source_url) DO UPDATE SET
           audio_url = COALESCE(excluded.audio_url, song_sources.audio_url),
           quality = COALESCE(excluded.quality, song_sources.quality),
           availability = COALESCE(excluded.availability, song_sources.availability)`,
        [songId, rec.tracker, url, audio, rec.quality, rec.availability, rec.durationSec],
      );
    }
  }
}

function resolveForRecord(url: string): string | null {
  // Reuse the tracker resolver without importing internals twice.
  try {
    const u = new URL(url);
    if (/(^|\.)pillows\.su$/i.test(u.hostname)) {
      const parts = u.pathname.split("/").filter(Boolean);
      const id = parts[parts.length - 1];
      if (parts[0] === "f" && /^[a-z0-9]{16,64}$/i.test(id)) return `https://api.pillows.su/api/download/${id}`;
      return null;
    }
    if (/\.(mp3|m4a|wav|flac|ogg|aiff?|opus)(\?|$)/i.test(u.pathname)) return url;
    return null;
  } catch {
    return null;
  }
}

function qualityRank(q: string): number {
  const v = q.toLowerCase();
  if (v.includes("lossless")) return 5;
  if (v.includes("cd quality")) return 4;
  if (v.includes("high quality")) return 3;
  if (v.includes("recording")) return 2;
  if (v.includes("low")) return 1;
  return 0;
}

function availabilityRank(a: string): number {
  const v = a.toLowerCase();
  if (v.includes("og file")) return 6;
  if (v.includes("full")) return 5;
  if (v.includes("partial")) return 4;
  if (v.includes("snippet")) return 3;
  if (v.includes("confirmed")) return 2;
  return 1;
}

export function lastSync() {
  return get<{ id: number; started_at: string; finished_at: string; status: string; added: number; updated: number; removed: number; trigger: string; errors: string; detail: string }>(
    "SELECT * FROM sync_runs ORDER BY id DESC LIMIT 1",
  );
}

export function syncRuns(limit = 20) {
  return all(
    "SELECT id, started_at, finished_at, status, trigger, added, updated, unchanged, removed, errors, detail FROM sync_runs ORDER BY id DESC LIMIT ?",
    [limit],
  );
}

export const TRACKER_SHEET_IDS = () => ({
  tracker1: `${process.env.TRACKER_1_ID ?? "1Irtfvymu26CShYowLMMfD-rM0o9CJqE6-BBSlYsAaF4"}#gid=${process.env.TRACKER_1_GID ?? "1962169030"}`,
  tracker2: `${process.env.TRACKER_2_ID ?? "1ivoRJskby8zykhH_szifY4a1HIQCTnVh6c2WfIfMbkM"}#gid=${process.env.TRACKER_2_GID ?? "0"}`,
});

export { canonicalEraName };
