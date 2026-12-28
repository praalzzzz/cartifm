import { fail, handler } from "@/lib/server/http";
import { getSessionUser } from "@/lib/server/auth";
import { getPlayable } from "@/lib/server/songs";
import { get } from "@/lib/server/db";
import { addId3Tag, fetchTrackAudio, readCover, safeFilename, zipResponse } from "@/lib/server/download";
import { exportLyrics, type LyricsFormat } from "@/lib/server/lyrics";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

/**
 * Downloads one track. The audio comes from the external source and is tagged
 * with real ID3 metadata (title, artist, era, cover art) before it leaves the
 * server. With ?lyrics=lrc or ?lyrics=ttml the audio and the lyrics file are
 * returned together as a ZIP. Gated by the downloads feature flag.
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handler(async () => {
    const flag = get<{ enabled: number }>("SELECT enabled FROM feature_flags WHERE key = 'downloads'");
    if (flag && flag.enabled === 0) return fail(403, "Downloads are disabled on this deployment.");
    const id = Number((await params).id);
    const playable = Number.isFinite(id) ? getPlayable(id) : null;
    if (!playable) return fail(404, "Track not found.");
    if (!playable.sources.length) return fail(409, "This recording has no audio source to download.");
    const user = await getSessionUser();
    if (!user) return fail(401, "Sign in to download audio.");

    const lyricsParam = new URL(request.url).searchParams.get("lyrics");
    const lyricsFormat: LyricsFormat | null = lyricsParam === "lrc" || lyricsParam === "ttml" ? lyricsParam : null;

    const fetched = await fetchTrackAudio(playable);
    if (!fetched) return fail(502, "The source did not return the file. Try again later.");

    const cover = await readCover(playable.cover, new URL(request.url).origin);
    const tagged = addId3Tag(fetched.data, {
      title: playable.title,
      artist: playable.artist || "Playboi Carti",
      album: playable.eraName,
      cover,
    });
    const base = safeFilename(`${playable.artist || "Playboi Carti"} - ${playable.title}`);
    const audioName = `${base}.${fetched.ext}`;

    const lyrics = lyricsFormat ? exportLyrics(id, lyricsFormat) : null;
    if (lyrics && lyricsFormat) {
      const lyricsName = safeFilename(`${playable.title}${lyricsFilenameSuffix(lyricsFormat)}`);
      const lyricsBody = Buffer.from(lyrics.content, "utf8");
      async function* entries() {
        yield { name: audioName, data: tagged };
        yield { name: lyricsName, data: lyricsBody };
      }
      return zipResponse(entries(), `${base}.zip`);
    }

    return new Response(new Uint8Array(tagged), {
      headers: {
        "content-type": fetched.contentType || "audio/mpeg",
        "content-disposition": `attachment; filename="${audioName}"`,
        "content-length": String(tagged.length),
        "cache-control": "no-store",
      },
    });
  });
}

function lyricsFilenameSuffix(format: LyricsFormat): string {
  return format === "ttml" ? ".ttml" : ".lrc";
}
