import { body, fail, handler, ok, str } from "@/lib/server/http";
import { audit, auditList, requirePermission } from "@/lib/server/auth";
import { hasPermission } from "@/lib/rbac";
import { all, get, json, run } from "@/lib/server/db";
import { pendingSubmissions, upsertLyrics } from "@/lib/server/lyrics";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return handler(async () => {
    const user = await requirePermission("analytics.read");
    const section = str(new URL(request.url).searchParams.get("section"), 30);
    const can = (p: Parameters<typeof hasPermission>[2]) => hasPermission(user.role, user.permissions_extra, p);

    if (section === "overview") {
      return ok({
        totals: {
          users: get<{ n: number }>("SELECT COUNT(*) AS n FROM users")?.n ?? 0,
          songs: get<{ n: number }>("SELECT COUNT(*) AS n FROM songs WHERE archived = 0")?.n ?? 0,
          playable: get<{ n: number }>("SELECT COUNT(*) AS n FROM songs WHERE archived = 0 AND audio_status = 'ready'")?.n ?? 0,
          plays: get<{ n: number }>("SELECT COUNT(*) AS n FROM plays")?.n ?? 0,
          likes: get<{ n: number }>("SELECT COUNT(*) AS n FROM likes")?.n ?? 0,
          eras: get<{ n: number }>("SELECT COUNT(*) AS n FROM eras")?.n ?? 0,
          playlists: get<{ n: number }>("SELECT COUNT(*) AS n FROM playlists")?.n ?? 0,
          openReports: get<{ n: number }>("SELECT COUNT(*) AS n FROM reports WHERE status = 'open'")?.n ?? 0,
        },
        audio: all("SELECT audio_status AS status, COUNT(*) AS n FROM songs WHERE archived = 0 GROUP BY audio_status"),
        sources: all("SELECT tracker, COUNT(*) AS n, SUM(CASE WHEN verify_status = 'ok' THEN 1 ELSE 0 END) AS ok FROM song_sources GROUP BY tracker"),
        topSongs: all(
          `SELECT s.id, s.title, e.name AS era, s.play_count FROM songs s JOIN eras e ON e.id = s.era_id WHERE s.play_count > 0 ORDER BY s.play_count DESC LIMIT 10`,
        ),
        topEras: all(
          `SELECT e.name, COUNT(p.id) AS plays FROM plays p JOIN songs s ON s.id = p.song_id JOIN eras e ON e.id = s.era_id GROUP BY e.id ORDER BY plays DESC LIMIT 8`,
        ),
        recentUsers: all("SELECT id, username, role, created_at FROM users ORDER BY id DESC LIMIT 8"),
      });
    }

    if (section === "reports") {
      return ok({
        reports: all(
          `SELECT r.*, u.username AS reporter FROM reports r LEFT JOIN users u ON u.id = r.reporter_id ORDER BY CASE WHEN r.status = 'open' THEN 0 ELSE 1 END, r.id DESC LIMIT 100`,
        ),
      });
    }

    if (section === "flags") {
      return ok({ flags: all("SELECT * FROM feature_flags ORDER BY key") });
    }

    if (section === "audit") {
      if (!can("audit.read")) return fail(403, "Your role cannot read the audit log.");
      return ok({ logs: auditList(150) });
    }

    if (section === "broken") {
      return ok({
        broken: all(
          `SELECT ss.id, ss.song_id, ss.tracker, ss.source_url, ss.audio_url, ss.verify_status, ss.fail_count, ss.verified_at,
                  s.title, e.name AS era
             FROM song_sources ss JOIN songs s ON s.id = ss.song_id JOIN eras e ON e.id = s.era_id
            WHERE ss.verify_status = 'broken' OR s.audio_status = 'broken'
            ORDER BY ss.fail_count DESC LIMIT 100`,
        ),
        unverified: get<{ n: number }>("SELECT COUNT(*) AS n FROM song_sources WHERE audio_url IS NOT NULL AND verify_status = 'unverified'")?.n ?? 0,
      });
    }

    if (section === "lyrics") {
      return ok({
        submissions: pendingSubmissions().map((row) => ({ ...row, lines: json(row.lines, []) })),
        songs: all(
          `SELECT s.id, s.title, e.name AS era, l.synced, l.status, l.updated_at
             FROM lyrics l JOIN songs s ON s.id = l.song_id JOIN eras e ON e.id = s.era_id ORDER BY l.updated_at DESC LIMIT 100`,
        ),
      });
    }

    if (section === "duplicates") {
      const groups = all<{ group_key: string; c: number; ids: string; titles: string }>(
        `SELECT group_key, COUNT(*) AS c, GROUP_CONCAT(id) AS ids, GROUP_CONCAT(title, ' | ') AS titles
           FROM songs WHERE archived = 0 GROUP BY group_key HAVING c > 1 ORDER BY c DESC LIMIT 80`,
      );
      return ok({ groups });
    }

    if (section === "music") {
      return ok({
        eras: all("SELECT id, name, slug, accent, cover_path, sort_order, is_hidden, manual, period_start, period_end, description FROM eras ORDER BY sort_order, name"),
      });
    }

    return fail(400, "Unknown section.");
  });
}

export async function POST(request: Request) {
  return handler(async () => {
    const user = await requirePermission("catalog.read");
    const data = await body(request);
    const action = str(data.action, 30);
    const can = (p: Parameters<typeof hasPermission>[2]) => hasPermission(user.role, user.permissions_extra, p);

    if (action === "flag") {
      if (!can("flags.manage")) return fail(403, "Your role cannot change feature flags.");
      const key = str(data.key, 40);
      if (key === "jam" && !can("tracker.sync") && user.role !== "owner") return fail(403, "Only owners and admins touch jam flags.");
      run("UPDATE feature_flags SET enabled = ? WHERE key = ?", [data.enabled ? 1 : 0, key]);
      audit(user.id, "flag.set", `flag:${key}`, data.enabled ? "on" : "off");
      return ok({ ok: true });
    }

    if (action === "resolve-report") {
      if (!can("report.review")) return fail(403, "Your role cannot review reports.");
      const id = Number(data.id);
      run("UPDATE reports SET status = ?, notes = ?, resolved_by = ? WHERE id = ?", [str(data.status, 20) || "resolved", str(data.notes, 500), user.id, id]);
      audit(user.id, "report.resolve", `report:${id}`, str(data.status, 20));
      return ok({ ok: true });
    }

    if (action === "lyrics-save") {
      if (!can("lyrics.manage")) return fail(403, "Your role cannot edit lyrics.");
      const songId = Number(data.songId);
      const text = str(data.text, 30000);
      if (!songId) return fail(400, "Song is required.");
      const lines = text
        .split(/\r?\n/)
        .filter((line) => line.trim().length > 0)
        .map((line) => {
          const match = line.match(/^\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]\s*(.*)$/);
          if (match) {
            const t = Number(match[1]) * 60 + Number(match[2]) + (match[3] ? Number(`0.${match[3]}`) : 0);
            return { t: Math.round(t * 100) / 100, text: match[4].trim() };
          }
          return { t: null, text: line.trim() };
        });
      const synced = lines.some((l) => l.t != null);
      upsertLyrics({ songId, lines, synced, source: str(data.source, 200) || "Staff transcription", status: str(data.status, 20) || "published", updatedBy: user.id });
      audit(user.id, "lyrics.save", `song:${songId}`, `${lines.length} lines, synced=${synced}`);
      return ok({ ok: true, lines: lines.length, synced });
    }

    if (action === "lyrics-approve" || action === "lyrics-reject") {
      if (!can("lyrics.manage")) return fail(403, "Your role cannot review lyrics.");
      const id = Number(data.id);
      const sub = get<{ song_id: number; lines: string; status: string }>("SELECT song_id, lines, status FROM lyric_submissions WHERE id = ?", [id]);
      if (!sub) return fail(404, "Submission not found.");
      if (sub.status !== "pending") return fail(409, "Already reviewed.");
      if (action === "lyrics-approve") {
        const lines = json<{ t: number | null; text: string }[]>(sub.lines, []);
        upsertLyrics({ songId: sub.song_id, lines, synced: lines.some((l) => l.t != null), source: "Community correction", status: "published", updatedBy: user.id });
        run("UPDATE lyric_submissions SET status = 'approved', reviewed_by = ? WHERE id = ?", [user.id, id]);
      } else {
        run("UPDATE lyric_submissions SET status = 'rejected', reviewed_by = ? WHERE id = ?", [user.id, id]);
      }
      audit(user.id, `lyrics.${action}`, `submission:${id}`);
      return ok({ ok: true });
    }

    return fail(400, "Unknown action.");
  });
}
