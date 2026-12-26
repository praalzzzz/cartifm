import { body, clientKey, fail, handler, ok, str } from "@/lib/server/http";
import { createSession, rateLimit, verifyPassword } from "@/lib/server/auth";
import { get } from "@/lib/server/db";

export async function POST(request: Request) {
  return handler(async () => {
    if (!rateLimit(`login:${clientKey(request)}`, 12, 60_000)) return fail(429, "Too many attempts. Wait a minute.");
    const data = await body(request);
    const identifier = str(data.identifier, 120).toLowerCase();
    const password = str(data.password, 200);
    if (!identifier || !password) return fail(400, "Enter your username or email and password.");

    const user = get<{ id: number; username: string; password_hash: string; role: string; banned: number }>(
      "SELECT id, username, password_hash, role, banned FROM users WHERE username = ? OR email = ?",
      [identifier, identifier],
    );
    if (!user || !verifyPassword(password, user.password_hash)) return fail(401, "Wrong username or password.");
    if (user.banned) return fail(403, "This account is suspended.");
    await createSession(user.id, request.headers.get("user-agent") ?? undefined);
    return ok({ id: user.id, username: user.username, role: user.role });
  });
}
