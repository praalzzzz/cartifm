import { fail, handler } from "@/lib/server/http";
import { getSessionUser } from "@/lib/server/auth";
import { getPlayable } from "@/lib/server/songs";
import { get } from "@/lib/server/db";

/**
 * Streams a local copy of a track from its external source. Nothing is stored
 * on the server. The response is the source audio with a filename header; the
 * client saves it on the user's device. Gated by the downloads feature flag.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handler(async () => {
    const flag = get<{ enabled: number }>("SELECT enabled FROM feature_flags WHERE key = 'downloads'");
    if (flag && flag.enabled === 0) return fail(403, "Downloads are disabled on this deployment.");
    const id = Number((await params).id);
    const playable = Number.isFinite(id) ? getPlayable(id) : null;
    if (!playable) return fail(404, "Track not found.");
    if (!playable.sources.length) return fail(409, "This recording has no audio source to download.");
    const user = await getSessionUser();
    if (!user) return fail(401, "Sign in to download audio.");

    const source = playable.sources[0];
    const allowed = /^https:\/\/(api\.pillows\.su|[a-z0-9.-]+)\//i;
    if (!allowed.test(source.url)) return fail(400, "Source URL is not allowed.");
    const upstream = await fetch(source.url, { headers: { "user-agent": "CartiFM/1.0" }, signal: AbortSignal.timeout(60_000) });
    if (!upstream.ok || !upstream.body) return fail(502, "The source did not return the file.");
    const contentType = upstream.headers.get("content-type") ?? "audio/mpeg";
    const filename = `${playable.title} - ${playable.eraName}.mp3`.replace(/[/\\?%*:|"<>]/g, "-");
    return new Response(upstream.body, {
      headers: {
        "content-type": contentType,
        "content-disposition": `attachment; filename="${filename}"`,
        "cache-control": "no-store",
      },
    });
  });
}
