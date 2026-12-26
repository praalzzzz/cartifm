import { body, fail, handler, ok, str } from "@/lib/server/http";
import { audit, requirePermission } from "@/lib/server/auth";
import { all, get, run, tx } from "@/lib/server/db";
import { slugify } from "@/lib/tracker";

export async function GET() {
  return handler(async () => {
    await requirePermission("era.manage");
    const eras = all(
      `SELECT e.*, (SELECT COUNT(*) FROM songs s WHERE s.era_id = e.id AND s.archived = 0) AS track_count
         FROM eras e ORDER BY e.sort_order ASC, e.name ASC`,
    );
    return ok({ eras });
  });
}

export async function POST(request: Request) {
  return handler(async () => {
    const user = await requirePermission("era.manage");
    const data = await body(request);
    const name = str(data.name, 80);
    if (!name) return fail(400, "Name the era.");
    let slug = str(data.slug, 80) || slugify(name);
    if (get("SELECT 1 FROM eras WHERE slug = ?", [slug])) slug = `${slug}-${Date.now().toString(36).slice(-4)}`;
    const info = run(
      `INSERT INTO eras (slug, name, description, period_start, period_end, accent, cover_path, sort_order, manual) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)`,
      [
        slug,
        name,
        str(data.description, 1000),
        str(data.periodStart, 10) || null,
        str(data.periodEnd, 10) || null,
        str(data.accent, 20) || "#d9482b",
        str(data.coverPath, 300) || null,
        Number(data.sortOrder) || 100,
      ],
    );
    audit(user.id, "era.create", `era:${info.lastInsertRowid}`, name);
    return ok({ id: Number(info.lastInsertRowid), slug });
  });
}

export async function PATCH(request: Request) {
  return handler(async () => {
    const user = await requirePermission("era.manage");
    const data = await body(request);
    const id = Number(data.id);
    const era = get<{ id: number }>("SELECT id FROM eras WHERE id = ?", [id]);
    if (!era) return fail(404, "Era not found.");

    // Merge another era into this one.
    if (data.action === "merge" && data.sourceId) {
      const sourceId = Number(data.sourceId);
      if (sourceId === id) return fail(400, "Pick a different era to merge.");
      tx(() => {
        run("UPDATE songs SET era_id = ?, manual_overrides = '{\"era_id\":true}' WHERE era_id = ?", [id, sourceId]);
        run("UPDATE OR IGNORE era_favorites SET era_id = ? WHERE era_id = ?", [id, sourceId]);
        run("DELETE FROM era_favorites WHERE era_id = ?", [sourceId]);
        run("DELETE FROM eras WHERE id = ?", [sourceId]);
      });
      audit(user.id, "era.merge", `era:${id}`, `absorbed ${sourceId}`);
      return ok({ ok: true });
    }

    run(
      `UPDATE eras SET name = COALESCE(?, name), slug = COALESCE(?, slug), description = COALESCE(?, description),
        period_start = ?, period_end = ?, accent = COALESCE(?, accent), cover_path = ?, sort_order = COALESCE(?, sort_order),
        is_hidden = COALESCE(?, is_hidden), manual = 1, updated_at = datetime('now') WHERE id = ?`,
      [
        data.name === undefined ? null : str(data.name, 80),
        data.slug === undefined ? null : slugify(str(data.slug, 80)),
        data.description === undefined ? null : str(data.description, 2000),
        data.periodStart === undefined ? get<{ period_start: string | null }>("SELECT period_start FROM eras WHERE id = ?", [id])?.period_start ?? null : str(data.periodStart, 10) || null,
        data.periodEnd === undefined ? get<{ period_end: string | null }>("SELECT period_end FROM eras WHERE id = ?", [id])?.period_end ?? null : str(data.periodEnd, 10) || null,
        data.accent === undefined ? null : str(data.accent, 20),
        data.coverPath === undefined ? get<{ cover_path: string | null }>("SELECT cover_path FROM eras WHERE id = ?", [id])?.cover_path ?? null : str(data.coverPath, 300) || null,
        data.sortOrder === undefined ? null : Number(data.sortOrder),
        data.isHidden === undefined ? null : data.isHidden ? 1 : 0,
        id,
      ],
    );
    audit(user.id, "era.update", `era:${id}`, str(data.name, 80));
    return ok({ ok: true });
  });
}

export async function DELETE(request: Request) {
  return handler(async () => {
    const user = await requirePermission("era.manage");
    const id = Number(new URL(request.url).searchParams.get("id"));
    const era = get<{ id: number; name: string }>("SELECT id, name FROM eras WHERE id = ?", [id]);
    if (!era) return fail(404, "Era not found.");
    const count = get<{ n: number }>("SELECT COUNT(*) AS n FROM songs WHERE era_id = ?", [id])?.n ?? 0;
    if (count > 0) return fail(409, "Merge or move this era's tracks before deleting it.");
    run("DELETE FROM eras WHERE id = ?", [id]);
    audit(user.id, "era.delete", `era:${id}`, era.name);
    return ok({ ok: true });
  });
}
