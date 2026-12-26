import { body, fail, handler, ok, str } from "@/lib/server/http";
import { audit, getSessionUser, requirePermission, requireUser } from "@/lib/server/auth";
import { get, run } from "@/lib/server/db";
import { hasPermission } from "@/lib/rbac";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handler(async () => {
    const id = Number((await params).id);
    const user = await getSessionUser();
    const row = get<Record<string, unknown>>(
      `SELECT a.*, u.username AS author_name, u.role AS author_role FROM announcements a LEFT JOIN users u ON u.id = a.author_id WHERE a.id = ?`,
      [id],
    );
    if (!row) return fail(404, "Announcement not found.");
    if (row.status !== "published" && !(user && hasPermission(user.role, user.permissions_extra, "announcement.write"))) {
      return fail(404, "Announcement not found.");
    }
    if (user) {
      run("INSERT INTO announcement_reads (user_id, announcement_id) VALUES (?, ?) ON CONFLICT(user_id, announcement_id) DO NOTHING", [user.id, id]);
    }
    return ok({ announcement: row });
  });
}

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handler(async () => {
    const user = await requirePermission("announcement.write");
    const id = Number((await params).id);
    const existing = get<{ author_id: number; title: string }>("SELECT author_id, title FROM announcements WHERE id = ?", [id]);
    if (!existing) return fail(404, "Announcement not found.");
    const canAll = hasPermission(user.role, user.permissions_extra, "announcement.publish");
    if (existing.author_id !== user.id && !canAll) return fail(403, "You can edit only your own announcements.");
    const data = await body(request);
    const status = str(data.status, 20);
    if (status === "published" && !hasPermission(user.role, user.permissions_extra, "announcement.publish")) {
      return fail(403, "Your role cannot publish.");
    }
    run(
      `UPDATE announcements SET title = COALESCE(?, title), body = COALESCE(?, body), cover_path = COALESCE(?, cover_path),
        category = COALESCE(?, category), priority = COALESCE(?, priority), pinned = COALESCE(?, pinned),
        status = COALESCE(?, status), publish_at = COALESCE(?, publish_at), expires_at = ?,
        updated_at = datetime('now') WHERE id = ?`,
      [
        data.title === undefined ? null : str(data.title, 120),
        data.body === undefined ? null : str(data.body, 6000),
        data.coverPath === undefined ? null : str(data.coverPath, 300),
        data.category === undefined ? null : str(data.category, 40),
        data.priority === undefined ? null : str(data.priority, 20),
        data.pinned === undefined ? null : data.pinned ? 1 : 0,
        status || null,
        data.publishAt === undefined ? null : str(data.publishAt, 40),
        data.expiresAt === undefined ? get<{ expires_at: string | null }>("SELECT expires_at FROM announcements WHERE id = ?", [id])?.expires_at ?? null : str(data.expiresAt, 40) || null,
        id,
      ],
    );
    audit(user.id, "announcement.update", `announcement:${id}`, str(data.title, 120));
    return ok({ ok: true });
  });
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handler(async () => {
    const user = await requireUser();
    const id = Number((await params).id);
    const existing = get<{ author_id: number; title: string }>("SELECT author_id, title FROM announcements WHERE id = ?", [id]);
    if (!existing) return fail(404, "Announcement not found.");
    if (existing.author_id !== user.id && user.role !== "owner" && user.role !== "admin") return fail(403, "You cannot delete this announcement.");
    run("DELETE FROM announcements WHERE id = ?", [id]);
    audit(user.id, "announcement.delete", `announcement:${id}`, existing.title);
    return ok({ ok: true });
  });
}
