import { body, fail, handler, ok, str } from "@/lib/server/http";
import { requireUser } from "@/lib/server/auth";
import { all, get, run } from "@/lib/server/db";
import type { SmartRules } from "@/lib/types";

export async function GET() {
  return handler(async () => {
    const user = await requireUser();
    const rows = all<{
      id: number;
      name: string;
      description: string;
      cover_path: string | null;
      is_public: number;
      is_collab: number;
      smart_rules: string | null;
      updated_at: string;
      owner_id: number;
      track_count: number;
    }>(
      `SELECT p.*, (SELECT COUNT(*) FROM playlist_items pi WHERE pi.playlist_id = p.id) AS track_count
         FROM playlists p WHERE p.owner_id = ? ORDER BY p.updated_at DESC`,
      [user.id],
    );
    return ok({
      playlists: rows.map((r) => ({
        id: r.id,
        name: r.name,
        description: r.description,
        coverPath: r.cover_path,
        isPublic: Boolean(r.is_public),
        isCollab: Boolean(r.is_collab),
        smartRules: r.smart_rules ? JSON.parse(r.smart_rules) : null,
        trackCount: r.track_count,
        ownerId: r.owner_id,
        updatedAt: r.updated_at,
      })),
    });
  });
}

export async function POST(request: Request) {
  return handler(async () => {
    const user = await requireUser();
    const data = await body(request);
    const name = str(data.name, 80);
    if (!name) return fail(400, "Give the playlist a name.");
    const smartRules = data.smartRules ? (JSON.stringify(data.smartRules) as string) : null;
    if (smartRules && smartRules.length > 4000) return fail(400, "Smart rules are too large.");
    const info = run("INSERT INTO playlists (owner_id, name, description, smart_rules, is_public) VALUES (?, ?, ?, ?, ?)", [
      user.id,
      name,
      str(data.description, 500),
      smartRules,
      data.isPublic ? 1 : 0,
    ]);
    const id = Number(info.lastInsertRowid);
    const row = get("SELECT * FROM playlists WHERE id = ?", [id]);
    return ok({ playlist: { ...row, smartRules: smartRules ? (JSON.parse(smartRules) as SmartRules) : null } });
  });
}
