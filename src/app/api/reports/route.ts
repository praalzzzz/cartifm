import { body, fail, handler, ok, str } from "@/lib/server/http";
import { getSessionUser } from "@/lib/server/auth";
import { run } from "@/lib/server/db";

export async function POST(request: Request) {
  return handler(async () => {
    const user = await getSessionUser();
    const data = await body(request);
    const reason = str(data.reason, 1000);
    if (reason.length < 5) return fail(400, "Describe the problem in a few words.");
    run("INSERT INTO reports (reporter_id, target_type, target_id, reason) VALUES (?, ?, ?, ?)", [
      user?.id ?? null,
      str(data.targetType, 24) || "song",
      str(data.targetId, 64) || "unknown",
      reason,
    ]);
    return ok({ ok: true, message: "Report sent to moderators." });
  });
}
