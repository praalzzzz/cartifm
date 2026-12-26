import { body, fail, handler, ok } from "@/lib/server/http";
import { getSessionUser } from "@/lib/server/auth";
import { all, get, run } from "@/lib/server/db";
import { getTrackById } from "@/lib/server/songs";

/** Community signals: ratings, reactions, era votes and real charts. */
export async function POST(request: Request) {
  return handler(async () => {
    const user = await getSessionUser();
    if (!user) return fail(401, "Sign in to take part.");
    const data = await body(request);
    const action = String(data.action ?? "");

    if (action === "rate") {
      const songId = Number(data.songId);
      const value = Math.max(1, Math.min(5, Number(data.value)));
      if (!Number.isFinite(songId)) return fail(400, "Invalid song.");
      run(
        "INSERT INTO ratings (user_id, song_id, value) VALUES (?, ?, ?) ON CONFLICT(user_id, song_id) DO UPDATE SET value = excluded.value",
        [user.id, songId, value],
      );
      return ok({ ok: true, rating: value });
    }

    if (action === "react") {
      const songId = Number(data.songId);
      const emoji = ["🔥", "💎", "🩸", "🧊"][Number(data.index) ?? 0] ?? "🔥";
      if (!Number.isFinite(songId)) return fail(400, "Invalid song.");
      run("INSERT OR IGNORE INTO reactions (user_id, song_id, emoji) VALUES (?, ?, ?)", [user.id, songId, emoji]);
      return ok({ ok: true, reactions: reactionsFor(songId) });
    }

    if (action === "favorite-era") {
      const eraId = Number(data.eraId);
      if (!Number.isFinite(eraId)) return fail(400, "Invalid era.");
      const exists = get("SELECT 1 FROM era_favorites WHERE user_id = ? AND era_id = ?", [user.id, eraId]);
      if (exists) run("DELETE FROM era_favorites WHERE user_id = ? AND era_id = ?", [user.id, eraId]);
      else run("INSERT INTO era_favorites (user_id, era_id) VALUES (?, ?)", [user.id, eraId]);
      return ok({ favorited: !exists });
    }

    return fail(400, "Unknown action.");
  });
}

export async function GET(request: Request) {
  return handler(async () => {
    const url = new URL(request.url);
    const songId = Number(url.searchParams.get("songId"));
    if (Number.isFinite(songId) && songId > 0) {
      const rating = get<{ average: number; count: number }>(
        "SELECT ROUND(AVG(value), 2) AS average, COUNT(*) AS count FROM ratings WHERE song_id = ?",
        [songId],
      );
      return ok({ rating: rating ?? { average: 0, count: 0 }, reactions: reactionsFor(songId) });
    }

    const weekly = all<{ song_id: number; n: number }>(
      `SELECT song_id, COUNT(*) AS n FROM plays WHERE played_at >= datetime('now', '-7 days') GROUP BY song_id ORDER BY n DESC LIMIT 20`,
    );
    const chart = weekly
      .map((row) => {
        const track = getTrackById(row.song_id);
        return track ? { track, plays: row.n } : null;
      })
      .filter(Boolean);

    const eraVotes = all<{ id: number; name: string; accent: string; slug: string; votes: number }>(
      `SELECT e.id, e.name, e.accent, e.slug, COUNT(ef.user_id) AS votes FROM eras e
         LEFT JOIN era_favorites ef ON ef.era_id = e.id GROUP BY e.id ORDER BY votes DESC, e.sort_order LIMIT 10`,
    );

    const newestMembers = all<{ username: string; role: string; created_at: string }>(
      "SELECT username, role, created_at FROM users WHERE is_public = 1 ORDER BY id DESC LIMIT 8",
    );

    const songOfDay = get<{ id: number }>(
      `SELECT id FROM songs WHERE archived = 0 AND audio_status = 'ready' ORDER BY (id + CAST(strftime('%j', 'now') AS INTEGER)) % 997 LIMIT 1`,
    );
    const eraOfWeek = get<{ slug: string; name: string; accent: string }>(
      `SELECT slug, name, accent FROM eras WHERE is_hidden = 0 AND (SELECT COUNT(*) FROM songs s WHERE s.era_id = eras.id) > 0
        ORDER BY (id * 7 + CAST(strftime('%W', 'now') AS INTEGER)) % 97 LIMIT 1`,
    );

    return ok({
      chart,
      eraVotes,
      newestMembers,
      songOfDay: songOfDay ? getTrackById(songOfDay.id) : null,
      eraOfWeek: eraOfWeek ?? null,
    });
  });
}

function reactionsFor(songId: number) {
  return all<{ emoji: string; n: number }>("SELECT emoji, COUNT(*) AS n FROM reactions WHERE song_id = ? GROUP BY emoji", [songId]);
}
