import { fail, handler, ok } from "@/lib/server/http";
import { getSessionUser } from "@/lib/server/auth";
import { all, get } from "@/lib/server/db";

export async function GET(_request: Request, { params }: { params: Promise<{ username: string }> }) {
  return handler(async () => {
    const username = (await params).username.toLowerCase();
    const viewer = await getSessionUser();
    const user = get<{
      id: number;
      username: string;
      display_name: string | null;
      avatar_path: string | null;
      bio: string;
      role: string;
      privacy: string;
      created_at: string;
      is_public: number;
    }>("SELECT id, username, display_name, avatar_path, bio, role, privacy, created_at, is_public FROM users WHERE username = ?", [username]);
    if (!user) return fail(404, "User not found.");
    let privacy: Record<string, boolean> = {};
    try {
      privacy = JSON.parse(user.privacy || "{}");
    } catch {
      privacy = {};
    }
    const isSelf = viewer?.id === user.id;
    if (privacy.publicProfile === false && !isSelf) return fail(403, "This profile is private.");

    const stats = {
      likes: get<{ n: number }>("SELECT COUNT(*) AS n FROM likes WHERE user_id = ?", [user.id])?.n ?? 0,
      playlists: get<{ n: number }>("SELECT COUNT(*) AS n FROM playlists WHERE owner_id = ? AND is_public = 1", [user.id])?.n ?? 0,
      followers: get<{ n: number }>("SELECT COUNT(*) AS n FROM follows WHERE following_id = ?", [user.id])?.n ?? 0,
      following: get<{ n: number }>("SELECT COUNT(*) AS n FROM follows WHERE follower_id = ?", [user.id])?.n ?? 0,
    };

    const topEras = all<{ name: string; accent: string; minutes: number }>(
      `SELECT e.name, e.accent, SUM(p.ms_played) / 60000 AS minutes FROM plays p
         JOIN songs s ON s.id = p.song_id JOIN eras e ON e.id = s.era_id
        WHERE p.user_id = ? GROUP BY e.id ORDER BY minutes DESC LIMIT 5`,
      [user.id],
    ).map((row) => ({ ...row, minutes: Math.round(row.minutes) }));

    const publicActivity =
      privacy.publicActivity || isSelf
        ? all<{ title: string; era: string; played_at: string }>(
            `SELECT s.title, e.name AS era, p.played_at FROM plays p JOIN songs s ON s.id = p.song_id JOIN eras e ON e.id = s.era_id
              WHERE p.user_id = ? ORDER BY p.played_at DESC LIMIT 10`,
            [user.id],
          )
        : [];

    return ok({
      profile: {
        id: user.id,
        username: user.username,
        displayName: user.display_name,
        avatar: user.avatar_path,
        bio: user.bio,
        role: user.role,
        createdAt: user.created_at,
        isSelf,
        following: viewer ? Boolean(get("SELECT 1 FROM follows WHERE follower_id = ? AND following_id = ?", [viewer.id, user.id])) : false,
      },
      stats,
      topEras,
      playlists: all<{ id: number; name: string; description: string; cover_path: string | null; n: number }>(
        `SELECT p.id, p.name, p.description, p.cover_path, (SELECT COUNT(*) FROM playlist_items pi WHERE pi.playlist_id = p.id) AS n
           FROM playlists p WHERE p.owner_id = ? AND (p.is_public = 1 OR ?) ORDER BY p.updated_at DESC LIMIT 20`,
        [user.id, isSelf ? 1 : 0],
      ),
      activity: publicActivity,
      badges: buildBadges(user.created_at, stats, user.role),
    });
  });
}

function buildBadges(createdAt: string, stats: { likes: number; playlists: number }, role: string) {
  const ageDays = Math.floor((Date.now() - new Date(createdAt).getTime()) / 86400_000);
  return [
    { key: "early", label: "Early member", earned: ageDays > 0 && new Date(createdAt) < new Date("2027-01-01") },
    { key: "veteran", label: "Veteran", earned: ageDays >= 365 || role === "veteran" },
    { key: "collector", label: "Collector", earned: stats.likes >= 50 },
    { key: "curator", label: "Curator", earned: stats.playlists >= 3 },
  ];
}
