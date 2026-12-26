import crypto from "node:crypto";
import { cookies } from "next/headers";
import { all, get, run } from "./db";
import { hasPermission, type Permission, type Role } from "@/lib/rbac";

export const SESSION_COOKIE = "cv_session";
const SESSION_DAYS = 30;

export interface SessionUser {
  id: number;
  username: string;
  email: string | null;
  display_name: string | null;
  avatar_path: string | null;
  bio: string;
  role: Role;
  permissions_extra: string[];
  privacy: Record<string, boolean>;
  created_at: string;
}

/* Passwords: scrypt with a per-user salt. Stored as scrypt$N$salt$hash. */
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 }).toString("hex");
  return `scrypt$16384$${salt}$${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split("$");
  if (parts.length !== 4 || parts[0] !== "scrypt") return false;
  const [, n, salt, hash] = parts;
  try {
    const derived = crypto.scryptSync(password, salt, 64, { N: Number(n), r: 8, p: 1 });
    const expected = Buffer.from(hash, "hex");
    return derived.length === expected.length && crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function randomToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString("base64url");
}

export async function createSession(userId: number, userAgent?: string): Promise<string> {
  const id = randomToken(32);
  const expires = new Date(Date.now() + SESSION_DAYS * 86400_000).toISOString();
  run("INSERT INTO sessions (id, user_id, expires_at, user_agent) VALUES (?, ?, ?, ?)", [id, userId, expires, userAgent ?? null]);
  const jar = await cookies();
  jar.set(SESSION_COOKIE, id, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_DAYS * 86400,
  });
  return id;
}

export async function destroySession() {
  const jar = await cookies();
  const id = jar.get(SESSION_COOKIE)?.value;
  if (id) run("DELETE FROM sessions WHERE id = ?", [id]);
  jar.delete(SESSION_COOKIE);
}

export async function getSessionUser(): Promise<SessionUser | null> {
  const jar = await cookies();
  const id = jar.get(SESSION_COOKIE)?.value;
  if (!id) return null;
  const row = get<SessionUser & { expires_at: string; banned: number }>(
    `SELECT u.id, u.username, u.email, u.display_name, u.avatar_path, u.bio, u.role,
            u.permissions_extra, u.privacy, u.created_at, s.expires_at, u.banned
       FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.id = ?`,
    [id],
  );
  if (!row) return null;
  if (new Date(row.expires_at).getTime() < Date.now()) {
    run("DELETE FROM sessions WHERE id = ?", [id]);
    return null;
  }
  if (Number(row.banned) === 1) return null;
  return {
    ...row,
    role: row.role as Role,
    permissions_extra: safeArray(row.permissions_extra),
    privacy: safeObject(row.privacy),
  };
}

function safeArray(value: unknown): string[] {
  if (Array.isArray(value)) return value as string[];
  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

function safeObject(value: unknown): Record<string, boolean> {
  if (value && typeof value === "object" && !Array.isArray(value)) return value as Record<string, boolean>;
  if (typeof value === "string") {
    try {
      return JSON.parse(value);
    } catch {
      return {};
    }
  }
  return {};
}

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export async function requireUser(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) throw new HttpError(401, "Sign in to do that.");
  return user;
}

export async function requirePermission(permission: Permission): Promise<SessionUser> {
  const user = await requireUser();
  if (!hasPermission(user.role, user.permissions_extra, permission)) {
    throw new HttpError(403, "Your role does not include this permission.");
  }
  return user;
}

export function audit(actorId: number | null, action: string, target: string, details = "") {
  run("INSERT INTO audit_logs (actor_id, action, target, details) VALUES (?, ?, ?, ?)", [actorId, action, target, details.slice(0, 500)]);
}

export function auditList(limit = 100) {
  return all(
    `SELECT a.*, u.username AS actor FROM audit_logs a LEFT JOIN users u ON u.id = a.actor_id ORDER BY a.id DESC LIMIT ?`,
    [limit],
  );
}

/** Generic fixed-window rate limiter, in-process. */
const buckets = new Map<string, { count: number; reset: number }>();
export function rateLimit(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  const bucket = buckets.get(key);
  if (!bucket || bucket.reset < now) {
    buckets.set(key, { count: 1, reset: now + windowMs });
    return true;
  }
  bucket.count += 1;
  return bucket.count <= limit;
}
