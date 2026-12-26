import { body, fail, handler, ok, str } from "@/lib/server/http";
import { audit, getSessionUser, requirePermission } from "@/lib/server/auth";
import { all, run } from "@/lib/server/db";
import { hasPermission } from "@/lib/rbac";

const CATEGORIES = ["News", "New Music", "Tracker Update", "Event", "Community", "Platform Update", "Important"];
const PRIORITIES = ["low", "normal", "high", "critical"];

function map(row: Record<string, unknown>) {
  return {
    id: row.id,
    title: row.title,
    body: row.body,
    coverPath: row.cover_path,
    category: row.category,
    priority: row.priority,
    pinned: Boolean(row.pinned),
    status: row.status,
    publishAt: row.publish_at,
    expiresAt: row.expires_at,
    createdAt: row.created_at,
    authorName: row.author_name ?? null,
    authorRole: row.author_role ?? null,
    read: row.read_at ? true : false,
  };
}

export async function GET(request: Request) {
  return handler(async () => {
    const url = new URL(request.url);
    const user = await getSessionUser();
    const wantAll = url.searchParams.get("scope") === "all";
    const canWrite = user ? hasPermission(user.role, user.permissions_extra, "announcement.write") : false;
    const rows = all<Record<string, unknown>>(
      `SELECT a.*, u.username AS author_name, u.role AS author_role, r.read_at
         FROM announcements a
         LEFT JOIN users u ON u.id = a.author_id
         LEFT JOIN announcement_reads r ON r.announcement_id = a.id AND r.user_id = ?
        ${wantAll && canWrite ? "" : "WHERE a.status = 'published' AND a.publish_at <= datetime('now') AND (a.expires_at IS NULL OR a.expires_at > datetime('now'))"}
        ORDER BY a.pinned DESC, a.publish_at DESC LIMIT 100`,
      [user?.id ?? -1],
    );
    return ok({ announcements: rows.map(map), canWrite });
  });
}

export async function POST(request: Request) {
  return handler(async () => {
    const user = await requirePermission("announcement.write");
    const data = await body(request);
    const title = str(data.title, 120);
    const text = str(data.body, 6000);
    if (title.length < 3) return fail(400, "Title is too short.");
    if (text.length < 5) return fail(400, "Description is too short.");
    const category = CATEGORIES.includes(str(data.category, 40)) ? str(data.category, 40) : "News";
    const priority = PRIORITIES.includes(str(data.priority, 20)) ? str(data.priority, 20) : "normal";
    if (str(data.status, 20) === "published" && !hasPermission(user.role, user.permissions_extra, "announcement.publish")) {
      return fail(403, "Your role can draft announcements but not publish them.");
    }
    const publishAt = str(data.publishAt, 40) || new Date().toISOString();
    const info = run(
      `INSERT INTO announcements (author_id, title, body, cover_path, category, priority, pinned, status, publish_at, expires_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        user.id,
        title,
        text,
        str(data.coverPath, 300) || null,
        category,
        priority,
        data.pinned ? 1 : 0,
        str(data.status, 20) === "draft" ? "draft" : "published",
        publishAt,
        str(data.expiresAt, 40) || null,
      ],
    );
    audit(user.id, "announcement.create", `announcement:${info.lastInsertRowid}`, title);
    return ok({ id: Number(info.lastInsertRowid) });
  });
}
