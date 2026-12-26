import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { fail, handler, ok } from "@/lib/server/http";
import { audit, requirePermission } from "@/lib/server/auth";
import { run } from "@/lib/server/db";

const ALLOWED = ["image/png", "image/jpeg", "image/webp", "image/svg+xml", "image/avif"];

/** Upload artwork (era covers, announcement covers, avatars) to /public/media. */
export async function POST(request: Request) {
  return handler(async () => {
    const user = await requirePermission("artwork.manage").catch(async () => {
      const mod = await import("@/lib/server/auth");
      return mod.requirePermission("announcement.write");
    });
    const form = await request.formData();
    const file = form.get("file");
    const target = String(form.get("target") ?? "era");
    const targetId = Number(form.get("targetId"));
    if (!(file instanceof File)) return fail(400, "No file given.");
    if (!ALLOWED.includes(file.type)) return fail(400, "Use PNG, JPEG, WebP, AVIF or SVG.");
    if (file.size > 6 * 1024 * 1024) return fail(400, "Image must be under 6 MB.");

    const ext = file.type === "image/png" ? "png" : file.type === "image/jpeg" ? "jpg" : file.type === "image/webp" ? "webp" : file.type === "image/avif" ? "avif" : "svg";
    const name = `${target}-${targetId || "new"}-${crypto.randomBytes(4).toString("hex")}.${ext}`;
    const dir = path.join(process.cwd(), "public", "media");
    await fs.mkdir(dir, { recursive: true });
    const buffer = Buffer.from(await file.arrayBuffer());
    await fs.writeFile(path.join(dir, name), buffer);
    const url = `/media/${name}`;

    if (target === "era" && targetId) {
      run("UPDATE eras SET cover_path = ?, manual = 1, updated_at = datetime('now') WHERE id = ?", [url, targetId]);
    }
    audit(user.id, "artwork.upload", `${target}:${targetId || ""}`, url);
    return ok({ url });
  });
}
