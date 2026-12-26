import { body, fail, handler, ok } from "@/lib/server/http";
import { requireUser } from "@/lib/server/auth";
import { toggleLike } from "@/lib/server/songs";

export async function POST(request: Request) {
  return handler(async () => {
    const user = await requireUser();
    const data = await body(request);
    const songId = Number(data.songId);
    if (!Number.isFinite(songId)) return fail(400, "Invalid song id.");
    return ok({ liked: toggleLike(user.id, songId) });
  });
}
