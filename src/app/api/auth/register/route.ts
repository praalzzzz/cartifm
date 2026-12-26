import { body, clientKey, fail, handler, ok, str } from "@/lib/server/http";
import { createSession, hashPassword, rateLimit } from "@/lib/server/auth";
import { get, run } from "@/lib/server/db";

export async function POST(request: Request) {
  return handler(async () => {
    if (!rateLimit(`register:${clientKey(request)}`, 8, 60_000)) return fail(429, "Too many attempts. Wait a minute.");
    const data = await body(request);
    const username = str(data.username, 24).toLowerCase();
    const email = str(data.email, 120).toLowerCase();
    const password = str(data.password, 200);

    if (!/^[a-z0-9_]{3,24}$/.test(username)) return fail(400, "Username: 3-24 characters, letters, numbers and underscore.");
    if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return fail(400, "Enter a valid email address.");
    if (password.length < 8) return fail(400, "Password must be at least 8 characters.");
    if (["owner", "admin", "moderator", "announcer", "carti", "playboi"].includes(username)) {
      return fail(400, "That username is reserved.");
    }
    if (get("SELECT 1 FROM users WHERE username = ?", [username])) return fail(409, "That username is taken.");
    if (email && get("SELECT 1 FROM users WHERE email = ?", [email])) return fail(409, "That email is already registered.");

    const info = run("INSERT INTO users (username, email, display_name, password_hash) VALUES (?, ?, ?, ?)", [
      username,
      email || null,
      str(data.displayName, 40) || username,
      hashPassword(password),
    ]);
    const userId = Number(info.lastInsertRowid);
    await createSession(userId, request.headers.get("user-agent") ?? undefined);
    return ok({ id: userId, username });
  });
}
