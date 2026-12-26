import { body, clientKey, fail, handler, ok, str } from "@/lib/server/http";
import { hashPassword, randomToken, rateLimit } from "@/lib/server/auth";
import { get, run } from "@/lib/server/db";

/**
 * Password reset. This deployment has no mail provider configured, so the
 * request step returns the reset token to the caller and writes it to the
 * server log. Wire an email provider before using this in production.
 */
export async function POST(request: Request) {
  return handler(async () => {
    if (!rateLimit(`reset:${clientKey(request)}`, 6, 60_000)) return fail(429, "Too many attempts. Wait a minute.");
    const data = await body(request);
    const action = str(data.action, 20);

    if (action === "request") {
      const identifier = str(data.identifier, 120).toLowerCase();
      const user = get<{ id: number }>("SELECT id FROM users WHERE username = ? OR email = ?", [identifier, identifier]);
      if (!user) return ok({ ok: true, message: "If the account exists, a reset link was created." });
      const token = randomToken(24);
      run("INSERT INTO password_resets (token, user_id, expires_at) VALUES (?, ?, datetime('now', '+1 hour'))", [token, user.id]);
      const url = `/reset?token=${token}`;
      console.info(`[password-reset] user=${user.id} url=${url}`);
      return ok({ ok: true, message: "Reset link created.", url, token });
    }

    if (action === "confirm") {
      const token = str(data.token, 100);
      const password = str(data.password, 200);
      if (password.length < 8) return fail(400, "Password must be at least 8 characters.");
      const row = get<{ user_id: number; used: number; expires_at: string }>(
        "SELECT user_id, used, expires_at FROM password_resets WHERE token = ?",
        [token],
      );
      if (!row || row.used || new Date(row.expires_at).getTime() < Date.now()) return fail(400, "This reset link is invalid or expired.");
      run("UPDATE users SET password_hash = ? WHERE id = ?", [hashPassword(password), row.user_id]);
      run("UPDATE password_resets SET used = 1 WHERE token = ?", [token]);
      run("DELETE FROM sessions WHERE user_id = ?", [row.user_id]);
      return ok({ ok: true });
    }

    return fail(400, "Unknown reset action.");
  });
}
