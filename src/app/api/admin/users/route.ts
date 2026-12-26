import { body, fail, handler, ok, str } from "@/lib/server/http";
import { audit, requirePermission } from "@/lib/server/auth";
import { all, get, run } from "@/lib/server/db";
import { canManageRole, ROLES, type Role } from "@/lib/rbac";

export async function GET(request: Request) {
  return handler(async () => {
    await requirePermission("user.moderate");
    const q = str(new URL(request.url).searchParams.get("q"), 60).toLowerCase();
    const rows = all<{
      id: number;
      username: string;
      email: string | null;
      display_name: string | null;
      role: string;
      banned: number;
      created_at: string;
      last_seen_at: string | null;
      permissions_extra: string;
    }>(
      `SELECT id, username, email, display_name, role, banned, created_at, last_seen_at, permissions_extra FROM users
        ${q ? "WHERE LOWER(username) LIKE ? OR LOWER(email) LIKE ?" : ""} ORDER BY id ASC LIMIT 200`,
      q ? [`%${q}%`, `%${q}%`] : [],
    );
    return ok({ users: rows.map((r) => ({ ...r, permissions_extra: JSON.parse(r.permissions_extra || "[]") })) });
  });
}

export async function PATCH(request: Request) {
  return handler(async () => {
    const actor = await requirePermission("user.moderate");
    const data = await body(request);
    const targetId = Number(data.id);
    const target = get<{ id: number; role: string; username: string }>("SELECT id, role, username FROM users WHERE id = ?", [targetId]);
    if (!target) return fail(404, "User not found.");

    if (data.role !== undefined) {
      const nextRole = str(data.role, 20) as Role;
      if (!ROLES.includes(nextRole)) return fail(400, "Unknown role.");
      if (!canManageRole(actor.role, target.role as Role) || !canManageRole(actor.role, nextRole)) {
        return fail(403, "You cannot assign that role.");
      }
      if (target.id === actor.id && nextRole !== actor.role) return fail(400, "You cannot change your own role.");
      run("UPDATE users SET role = ? WHERE id = ?", [nextRole, target.id]);
      run("DELETE FROM sessions WHERE user_id = ?", [target.id]);
      audit(actor.id, "user.role", `user:${target.id}`, `${target.role} -> ${nextRole}`);
    }

    if (data.permissionsExtra !== undefined) {
      if (actor.role !== "owner" && actor.role !== "admin") return fail(403, "Only admins can set extra permissions.");
      const list = Array.isArray(data.permissionsExtra) ? data.permissionsExtra.map(String).slice(0, 30) : [];
      run("UPDATE users SET permissions_extra = ? WHERE id = ?", [JSON.stringify(list), target.id]);
      audit(actor.id, "user.permissions", `user:${target.id}`, list.join(","));
    }

    if (data.banned !== undefined) {
      if (!canManageRole(actor.role, target.role as Role)) return fail(403, "You cannot moderate this account.");
      run("UPDATE users SET banned = ? WHERE id = ?", [data.banned ? 1 : 0, target.id]);
      if (data.banned) run("DELETE FROM sessions WHERE user_id = ?", [target.id]);
      audit(actor.id, "user.ban", `user:${target.id}`, data.banned ? "banned" : "unbanned");
    }

    if (data.resetAvatar) run("UPDATE users SET avatar_path = NULL WHERE id = ?", [target.id]);
    return ok({ ok: true });
  });
}
