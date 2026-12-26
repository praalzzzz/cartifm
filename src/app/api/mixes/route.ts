import { body, fail, handler, ok, str } from "@/lib/server/http";
import { requireUser } from "@/lib/server/auth";
import { all, run } from "@/lib/server/db";

export async function GET() {
  return handler(async () => {
    const user = await requireUser();
    const rows = all<{ id: number; name: string; description: string; items: string; is_public: number; updated_at: string }>(
      "SELECT id, name, description, items, is_public, updated_at FROM mixes WHERE owner_id = ? ORDER BY updated_at DESC",
      [user.id],
    );
    return ok({
      mixes: rows.map((r) => ({
        id: r.id,
        name: r.name,
        description: r.description,
        isPublic: Boolean(r.is_public),
        items: JSON.parse(r.items || "[]"),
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
    if (!name) return fail(400, "Name the mix.");
    const items = Array.isArray(data.items) ? data.items.slice(0, 100) : [];
    const info = run("INSERT INTO mixes (owner_id, name, description, items, is_public, settings) VALUES (?, ?, ?, ?, ?, ?)", [
      user.id,
      name,
      str(data.description, 400),
      JSON.stringify(items),
      data.isPublic ? 1 : 0,
      JSON.stringify(data.settings ?? {}),
    ]);
    return ok({ id: Number(info.lastInsertRowid) });
  });
}
