import { body, fail, handler, ok, str } from "@/lib/server/http";
import { requireUser } from "@/lib/server/auth";
import { all, run } from "@/lib/server/db";
import { getSessionUser } from "@/lib/server/auth";

export async function GET() {
  return handler(async () => {
    const user = await getSessionUser();
    if (!user) return ok({ presets: [] });
    const rows = all<{ name: string; data: string; id: number }>("SELECT id, name, data FROM presets WHERE user_id = ? ORDER BY id ASC", [user.id]);
    return ok({ presets: rows.map((r) => ({ id: r.id, name: r.name, data: JSON.parse(r.data) })) });
  });
}

export async function POST(request: Request) {
  return handler(async () => {
    const user = await requireUser();
    const data = await body(request);
    const name = str(data.name, 40);
    if (!name) return fail(400, "Name the preset.");
    const count = all("SELECT id FROM presets WHERE user_id = ?", [user.id]).length;
    if (count >= 20) return fail(400, "Preset limit reached (20).");
    run("INSERT INTO presets (user_id, name, data) VALUES (?, ?, ?)", [user.id, name, JSON.stringify(data.data ?? {})]);
    const rows = all<{ name: string; data: string; id: number }>("SELECT id, name, data FROM presets WHERE user_id = ? ORDER BY id ASC", [user.id]);
    return ok({ presets: rows.map((r) => ({ id: r.id, name: r.name, data: JSON.parse(r.data) })) });
  });
}

export async function DELETE(request: Request) {
  return handler(async () => {
    const user = await requireUser();
    const name = str(new URL(request.url).searchParams.get("name"), 40);
    run("DELETE FROM presets WHERE user_id = ? AND name = ?", [user.id, name]);
    const rows = all<{ name: string; data: string; id: number }>("SELECT id, name, data FROM presets WHERE user_id = ? ORDER BY id ASC", [user.id]);
    return ok({ presets: rows.map((r) => ({ id: r.id, name: r.name, data: JSON.parse(r.data) })) });
  });
}
