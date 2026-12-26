import { body, clientKey, fail, handler, ok, str } from "@/lib/server/http";
import { getSessionUser, rateLimit } from "@/lib/server/auth";
import { recordPlay } from "@/lib/server/songs";
import { queueScrobble } from "@/lib/server/lastfm";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handler(async () => {
    const id = Number((await params).id);
    if (!Number.isFinite(id)) return fail(400, "Invalid track id.");
    if (!rateLimit(`play:${clientKey(request)}`, 120, 60_000)) return fail(429, "Slow down.");
    const data = await body(request);
    const user = await getSessionUser();
    const msPlayed = Number(data.msPlayed) || 0;
    recordPlay({
      songId: id,
      userId: user?.id ?? null,
      sessionKey: str(data.sessionKey, 64) || null,
      msPlayed,
      completed: Boolean(data.completed),
      source: str(data.source, 20) || "stream",
      device: str(data.device, 20) || "web",
    });
    if (user) {
      // Last.fm needs at least 30 seconds (or half the track) to scrobble.
      queueScrobble(user.id, id, completedOrLong(msPlayed, Boolean(data.completed)));
    }
    return ok({ ok: true });
  });
}

function completedOrLong(msPlayed: number, completed: boolean) {
  return completed || msPlayed >= 30_000;
}
