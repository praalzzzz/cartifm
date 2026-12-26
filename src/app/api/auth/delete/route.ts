import { body, fail, handler, ok, str } from "@/lib/server/http";
import { destroySession, requireUser, verifyPassword } from "@/lib/server/auth";
import { get, run, tx } from "@/lib/server/db";

export async function POST(request: Request) {
  return handler(async () => {
    const user = await requireUser();
    const data = await body(request);
    const password = str(data.password, 200);
    const row = get<{ password_hash: string }>("SELECT password_hash FROM users WHERE id = ?", [user.id]);
    if (!row || !verifyPassword(password, row.password_hash)) return fail(401, "Password does not match.");
    tx(() => {
      run("DELETE FROM users WHERE id = ?", [user.id]);
    });
    await destroySession();
    return ok({ ok: true });
  });
}
