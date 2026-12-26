import { handler, ok } from "@/lib/server/http";
import { destroySession } from "@/lib/server/auth";

export async function POST() {
  return handler(async () => {
    await destroySession();
    return ok({ ok: true });
  });
}
