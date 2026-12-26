import { requireUser } from "@/lib/server/auth";
import { all, get } from "@/lib/server/db";
import { handler, ok } from "@/lib/server/http";

/** Data export: only the requesting user's own rows. */
export async function GET() {
  return handler(async () => {
    const user = await requireUser();
    const profile = get("SELECT id, username, email, display_name, role, bio, created_at, privacy FROM users WHERE id = ?", [user.id]);
    const data = {
      exportedAt: new Date().toISOString(),
      profile,
      likes: all("SELECT song_id, created_at FROM likes WHERE user_id = ?", [user.id]),
      playlists: all("SELECT id, name, description, is_public, created_at FROM playlists WHERE owner_id = ?", [user.id]),
      playlistItems: all(
        "SELECT pi.playlist_id, pi.song_id, pi.position FROM playlist_items pi JOIN playlists p ON p.id = pi.playlist_id WHERE p.owner_id = ?",
        [user.id],
      ),
      plays: all("SELECT song_id, played_at, ms_played, completed FROM plays WHERE user_id = ? ORDER BY played_at DESC LIMIT 5000", [user.id]),
      eraFavorites: all("SELECT era_id FROM era_favorites WHERE user_id = ?", [user.id]),
      mixes: all("SELECT id, name, description, items FROM mixes WHERE owner_id = ?", [user.id]),
      presets: all("SELECT name, data FROM presets WHERE user_id = ?", [user.id]),
      scrobbles: all("SELECT song_id, played_at, status FROM scrobbles WHERE user_id = ?", [user.id]),
    };
    return ok(data);
  });
}
