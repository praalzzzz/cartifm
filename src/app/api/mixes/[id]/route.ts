import { body, fail, handler, ok, str } from "@/lib/server/http";
import { getSessionUser, requireUser } from "@/lib/server/auth";
import { get, run } from "@/lib/server/db";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handler(async () => {
    const id = Number((await params).id);
    const row = get<{
      id: number;
      owner_id: number;
      name: string;
      description: string;
      items: string;
      settings: string;
      is_public: number;
      updated_at: string;
    }>("SELECT * FROM mixes WHERE id = ?", [id]);
    if (!row) return fail(404, "Mix not found.");
    const user = await getSessionUser();
    if (!row.is_public && row.owner_id !== user?.id) return fail(403, "This mix is private.");
    return ok({
      mix: {
        id: row.id,
        ownerId: row.owner_id,
        name: row.name,
        description: row.description,
        items: JSON.parse(row.items || "[]"),
        settings: JSON.parse(row.settings || "{}"),
        isPublic: Boolean(row.is_public),
        updatedAt: row.updated_at,
      },
    });
  });
}

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handler(async () => {
    const user = await requireUser();
    const id = Number((await params).id);
    const row = get<{ owner_id: number; items: string }>("SELECT owner_id, items FROM mixes WHERE id = ?", [id]);
    if (!row) return fail(404, "Mix not found.");
    if (row.owner_id !== user.id) return fail(403, "Only the owner can edit this mix.");
    const data = await body(request);
    run(
      `UPDATE mixes SET name = COALESCE(?, name), description = COALESCE(?, description), items = COALESCE(?, items),
        settings = COALESCE(?, settings), is_public = COALESCE(?, is_public), updated_at = datetime('now') WHERE id = ?`,
      [
        data.name === undefined ? null : str(data.name, 80),
        data.description === undefined ? null : str(data.description, 400),
        data.items === undefined ? null : JSON.stringify(data.items),
        data.settings === undefined ? null : JSON.stringify(data.settings),
        data.isPublic === undefined ? null : data.isPublic ? 1 : 0,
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
    const row = get<{ owner_id: number }>("SELECT owner_id FROM mixes WHERE id = ?", [id]);
    if (!row) return fail(404, "Mix not found.");
    if (row.owner_id !== user.id && user.role !== "owner") return fail(403, "Only the owner can delete this mix.");
    run("DELETE FROM mixes WHERE id = ?", [id]);
    return ok({ ok: true });
  });
}
