import { body, handler, ok } from "@/lib/server/http";
import { getSessionUser } from "@/lib/server/auth";
import { getIntegration, sendNowPlaying } from "@/lib/server/lastfm";

export async function POST(request: Request) {
  return handler(async () => {
    const user = await getSessionUser();
    if (!user) return ok({ ok: false });
    const data = await body(request);
    const trackId = Number(data.trackId);
    if (!Number.isFinite(trackId)) return ok({ ok: false });
    const integration = getIntegration(user.id);
    if (integration?.enabled && integration.secret) {
      await sendNowPlaying(user.id, trackId);
    }
    return ok({ ok: true });
  });
}
