import { body, fail, handler, ok } from "@/lib/server/http";
import { requireUser } from "@/lib/server/auth";
import { all, get, run, tx } from "@/lib/server/db";

async function canEdit(userId: number, role: string, playlistId: number) {
  const playlist = get<{ owner_id: number; is_collab: number }>("SELECT owner_id, is_collab FROM playlists WHERE id = ?", [playlistId]);
  if (!playlist) return false;
  if (playlist.owner_id === userId) return true;
  if (role === "owner" || role === "admin") return true;
  return Boolean(playlist.is_collab);
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handler(async () => {
    const user = await requireUser();
    const playlistId = Number((await params).id);
    if (!(await canEdit(user.id, user.role, playlistId))) return fail(403, "You cannot edit this playlist.");
    const data = await body(request);
    const ids: number[] = Array.isArray(data.songIds) ? data.songIds.map(Number).filter(Number.isFinite) : [Number(data.songId)].filter(Number.isFinite);
    if (!ids.length) return fail(400, "No songs given.");
    const max = get<{ m: number }>("SELECT COALESCE(MAX(position), -1) AS m FROM playlist_items WHERE playlist_id = ?", [playlistId])?.m ?? -1;
    tx(() => {
      ids.forEach((songId, index) => {
        run("INSERT INTO playlist_items (playlist_id, song_id, position, added_by) VALUES (?, ?, ?, ?)", [playlistId, songId, max + 1 + index, user.id]);
      });
      run("UPDATE playlists SET updated_at = datetime('now') WHERE id = ?", [playlistId]);
    });
    return ok({ ok: true, added: ids.length });
  });
}

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handler(async () => {
    const user = await requireUser();
    const playlistId = Number((await params).id);
    if (!(await canEdit(user.id, user.role, playlistId))) return fail(403, "You cannot edit this playlist.");
    const url = new URL(request.url);
    const itemId = Number(url.searchParams.get("itemId"));
    const songId = Number(url.searchParams.get("songId"));
    if (Number.isFinite(itemId) && itemId > 0) run("DELETE FROM playlist_items WHERE id = ? AND playlist_id = ?", [itemId, playlistId]);
    else if (Number.isFinite(songId) && songId > 0) run("DELETE FROM playlist_items WHERE song_id = ? AND playlist_id = ?", [songId, playlistId]);
    else return fail(400, "Give itemId or songId.");
    run("UPDATE playlists SET updated_at = datetime('now') WHERE id = ?", [playlistId]);
    return ok({ ok: true });
  });
}

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handler(async () => {
    const user = await requireUser();
    const playlistId = Number((await params).id);
    if (!(await canEdit(user.id, user.role, playlistId))) return fail(403, "You cannot edit this playlist.");
    const data = await body(request);
    const songIds: number[] = Array.isArray(data.order) ? data.order.map(Number).filter(Number.isFinite) : [];
    if (!songIds.length) return fail(400, "Give the new order as song ids.");
    tx(() => {
      const items = all<{ id: number; song_id: number }>("SELECT id, song_id FROM playlist_items WHERE playlist_id = ? ORDER BY position ASC", [playlistId]);
      const bySong = new Map<number, number[]>();
      items.forEach((item) => {
        const list = bySong.get(item.song_id) ?? [];
        list.push(item.id);
        bySong.set(item.song_id, list);
      });
      songIds.forEach((songId, position) => {
        const itemId = bySong.get(songId)?.shift();
        if (itemId) run("UPDATE playlist_items SET position = ? WHERE id = ?", [position, itemId]);
      });
      run("UPDATE playlists SET updated_at = datetime('now') WHERE id = ?", [playlistId]);
    });
    return ok({ ok: true });
  });
}
