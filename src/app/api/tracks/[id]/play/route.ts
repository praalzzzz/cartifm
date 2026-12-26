import { fail, handler, ok } from "@/lib/server/http";
import { getPlayable } from "@/lib/server/songs";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handler(async () => {
    const id = Number((await params).id);
    if (!Number.isFinite(id)) return fail(400, "Invalid track id.");
    const playable = getPlayable(id);
    if (!playable) return fail(404, "Track not found.");
    return ok(playable);
  });
}
