import { body, fail, handler, ok, str } from "@/lib/server/http";
import { requireUser, getSessionUser } from "@/lib/server/auth";
import { all, get, run } from "@/lib/server/db";
import { mapTrack, queryTracks, type SongRow } from "@/lib/server/songs";
import type { SmartRules } from "@/lib/types";

async function loadPlaylist(id: number) {
  return get<{
    id: number;
    owner_id: number;
    name: string;
    description: string;
    cover_path: string | null;
    is_public: number;
    is_collab: number;
    smart_rules: string | null;
    updated_at: string;
  }>("SELECT * FROM playlists WHERE id = ?", [id]);
}

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handler(async () => {
    const id = Number((await params).id);
    const playlist = await loadPlaylist(id);
    if (!playlist) return fail(404, "Playlist not found.");
    const user = await getSessionUser();
    if (!playlist.is_public && playlist.owner_id !== user?.id) return fail(403, "This playlist is private.");
    const rules = playlist.smart_rules ? (JSON.parse(playlist.smart_rules) as SmartRules) : null;

    let tracks;
    if (rules) {
      const result = queryTracks({
        eraId: rules.eraId,
        tags: rules.tags,
        quality: rules.quality,
        audioStatus: rules.audioStatus,
        minDuration: rules.minDuration,
        maxDuration: rules.maxDuration,
        likedBy: rules.likedOnly && user ? user.id : undefined,
        unheardBy: rules.unheard ? { userId: user?.id ?? null, sessionKey: null } : undefined,
        sort: rules.sort === "plays" ? "plays" : rules.sort === "duration" ? "duration" : rules.sort === "title" ? "title" : "recent",
        limit: Math.min(rules.limit ?? 100, 200),
      });
      tracks = result.tracks;
    } else {
      const rows = all<SongRow>(
        `SELECT s.*, e.name AS era_name, e.slug AS era_slug, e.accent AS era_accent, e.cover_path AS era_cover,
                (SELECT COUNT(*) FROM songs v WHERE v.group_key = s.group_key AND v.archived = 0) AS version_count
           FROM playlist_items pi JOIN songs s ON s.id = pi.song_id JOIN eras e ON e.id = s.era_id
          WHERE pi.playlist_id = ? ORDER BY pi.position ASC`,
        [id],
      );
      tracks = rows.map(mapTrack);
    }

    return ok({
      playlist: {
        id: playlist.id,
        name: playlist.name,
        description: playlist.description,
        coverPath: playlist.cover_path,
        isPublic: Boolean(playlist.is_public),
        isCollab: Boolean(playlist.is_collab),
        smartRules: rules,
        ownerId: playlist.owner_id,
        updatedAt: playlist.updated_at,
        ownerName: get<{ username: string }>("SELECT username FROM users WHERE id = ?", [playlist.owner_id])?.username ?? null,
      },
      tracks,
    });
  });
}

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handler(async () => {
    const user = await requireUser();
    const id = Number((await params).id);
    const playlist = await loadPlaylist(id);
    if (!playlist) return fail(404, "Playlist not found.");
    if (playlist.owner_id !== user.id && user.role !== "owner" && user.role !== "admin") return fail(403, "Only the owner can edit this playlist.");
    const data = await body(request);
    const rules = data.smartRules === undefined ? playlist.smart_rules : data.smartRules ? JSON.stringify(data.smartRules) : null;
    run(
      `UPDATE playlists SET name = ?, description = ?, cover_path = ?, is_public = ?, is_collab = ?, smart_rules = ?, updated_at = datetime('now') WHERE id = ?`,
      [
        data.name === undefined ? playlist.name : str(data.name, 80) || playlist.name,
        data.description === undefined ? playlist.description : str(data.description, 500),
        data.coverPath === undefined ? playlist.cover_path : str(data.coverPath, 300) || null,
        data.isPublic === undefined ? playlist.is_public : data.isPublic ? 1 : 0,
        data.isCollab === undefined ? playlist.is_collab : data.isCollab ? 1 : 0,
        rules,
        id,
      ],
    );
    return ok({ ok: true });
  });
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handler(async () => {
    const user = await requireUser();
    const id = Number((await params).id);
    const playlist = await loadPlaylist(id);
    if (!playlist) return fail(404, "Playlist not found.");
    if (playlist.owner_id !== user.id && user.role !== "owner") return fail(403, "Only the owner can delete this playlist.");
    run("DELETE FROM playlists WHERE id = ?", [id]);
    return ok({ ok: true });
  });
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  // Duplicate a playlist (kept here to avoid a separate route).
  return handler(async () => {
    const user = await requireUser();
    const id = Number((await params).id);
    const playlist = await loadPlaylist(id);
    if (!playlist) return fail(404, "Playlist not found.");
    if (!playlist.is_public && playlist.owner_id !== user.id) return fail(403, "This playlist is private.");
    const info = run("INSERT INTO playlists (owner_id, name, description, is_public, smart_rules) VALUES (?, ?, ?, 0, ?)", [
      user.id,
      `${playlist.name} copy`,
      playlist.description,
      playlist.smart_rules,
    ]);
    const newId = Number(info.lastInsertRowid);
    if (!playlist.smart_rules) {
      const items = all<{ song_id: number; position: number }>("SELECT song_id, position FROM playlist_items WHERE playlist_id = ?", [id]);
      items.forEach((item, index) => run("INSERT INTO playlist_items (playlist_id, song_id, position, added_by) VALUES (?, ?, ?, ?)", [newId, item.song_id, index, user.id]));
    }
    return ok({ id: newId });
  });
}

