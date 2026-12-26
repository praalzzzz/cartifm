import { body, fail, handler, ok } from "@/lib/server/http";
import { requireUser } from "@/lib/server/auth";
import { get, run } from "@/lib/server/db";

export async function POST(request: Request) {
  return handler(async () => {
    const me = await requireUser();
    const data = await body(request);
    const targetId = Number(data.userId);
    if (!Number.isFinite(targetId) || targetId === me.id) return fail(400, "Pick another user.");
    if (!get("SELECT 1 FROM users WHERE id = ?", [targetId])) return fail(404, "User not found.");
    if (get("SELECT 1 FROM follows WHERE follower_id = ? AND following_id = ?", [me.id, targetId])) {
      run("DELETE FROM follows WHERE follower_id = ? AND following_id = ?", [me.id, targetId]);
      return ok({ following: false });
    }
    run("INSERT INTO follows (follower_id, following_id) VALUES (?, ?)", [me.id, targetId]);
    return ok({ following: true });
  });
}
