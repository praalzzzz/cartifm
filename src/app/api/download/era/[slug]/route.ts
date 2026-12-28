import { fail, handler } from "@/lib/server/http";
import { getSessionUser } from "@/lib/server/auth";
import { getEraBySlug, getPlayable, getTrackById } from "@/lib/server/songs";
import { all, get } from "@/lib/server/db";
import { addId3Tag, fetchTrackAudio, readCover, safeFilename, zipResponse } from "@/lib/server/download";
import { exportLyrics, type LyricsFormat, type LyricsRecord } from "@/lib/server/lyrics";
import { getLyricsFor } from "@/lib/server/lyrics";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const MAX_TRACKS = 150;

/**
 * Downloads a whole era as a ZIP: tagged audio files with metadata, optional
 * lyrics files (.lrc or TTML/Spicy Lyrics), the cover and a metadata.json.
 * Query: ?lyrics=none|lrc|ttml
 */
export async function GET(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  return handler(async () => {
    const flag = get<{ enabled: number }>("SELECT enabled FROM feature_flags WHERE key = 'downloads'");
    if (flag && flag.enabled === 0) return fail(403, "Downloads are disabled on this deployment.");
    const user = await getSessionUser();
    if (!user) return fail(401, "Sign in to download eras.");

    const { slug } = await params;
    const era = getEraBySlug(slug);
    if (!era) return fail(404, "Era not found.");
    const eraName = era.name;
    const url = new URL(request.url);
    const lyricsParam = url.searchParams.get("lyrics");
    const lyricsFormat: LyricsFormat | null = lyricsParam === "lrc" || lyricsParam === "ttml" ? lyricsParam : null;

    const rows = all<{ id: number }>(
      `SELECT s.id FROM songs s
        WHERE s.era_id = ? AND s.archived = 0 AND s.is_canonical = 1 AND s.audio_status = 'ready'
        ORDER BY s.title COLLATE NOCASE ASC LIMIT ?`,
      [era.id, MAX_TRACKS],
    );
    if (!rows.length) return fail(409, "This era has no downloadable recordings yet.");

    const tracks = rows
      .map((row) => ({ track: getTrackById(row.id), playable: getPlayable(row.id) }))
      .filter((item): item is { track: NonNullable<ReturnType<typeof getTrackById>>; playable: NonNullable<ReturnType<typeof getPlayable>> } => Boolean(item.track && item.playable && item.playable.sources.length > 0));

    if (!tracks.length) return fail(409, "This era has no downloadable recordings yet.");

    const origin = url.origin;
    const cover = await readCover(era.cover_path, origin);
    const metadata = {
      era: { name: eraName, slug: era.slug, period: era.period_start ? `${era.period_start}${era.period_end && era.period_end !== era.period_start ? `–${era.period_end}` : ""}` : null, description: era.description },
      exportedAt: new Date().toISOString(),
      exportedBy: user.username,
      lyricsFormat: lyricsFormat ?? "none",
      tracks: tracks.map(({ track, playable }, index) => ({
        file: `${String(index + 1).padStart(2, "0")} - `,
        track: index + 1,
        title: track.title,
        artist: track.artist || "Playboi Carti",
        album: eraName,
        version: track.versionLabel,
        durationSec: track.durationSec,
        quality: track.quality,
        availability: track.availability,
        producers: track.producers,
        features: track.features,
        tags: track.tags,
        leakDate: track.leakDate,
        recordingDate: track.fileDate,
        notes: track.notes,
        aliases: track.aliases,
        sources: playable.sources.map((source) => ({ tracker: source.tracker, quality: source.quality, availability: source.availability })),
      })),
    };

    async function* entries() {
      yield { name: "metadata.json", data: Buffer.from(JSON.stringify(metadata, null, 2), "utf8") };
      if (cover) yield { name: `cover.${cover.mime === "image/png" ? "png" : "jpg"}`, data: cover.data };
      let written = 0;
      for (const { track, playable } of tracks) {
        const number = String(written + 1).padStart(2, "0");
        const lyrics: LyricsRecord | null = lyricsFormat ? getLyricsFor(track.id) : null;
        const fetched = await fetchTrackAudio(playable);
        if (!fetched) continue;
        const coverForTrack = (await readCover(track.cover, origin)) ?? cover;
        const tagged = addId3Tag(fetched.data, {
          title: track.title,
          artist: track.artist || "Playboi Carti",
          album: eraName,
          track: written + 1,
          year: track.leakDate?.slice(0, 4),
          cover: coverForTrack,
        });
        const base = safeFilename(`${number} - ${track.title}`);
        yield { name: `${base}.${fetched.ext}`, data: tagged };
        if (lyricsFormat && lyrics && lyrics.lines.length) {
          const exported = exportLyrics(track.id, lyricsFormat);
          if (exported) yield { name: `${base}${lyricsFormat === "ttml" ? ".ttml" : ".lrc"}`, data: Buffer.from(exported.content, "utf8") };
        }
        written += 1;
      }
    }

    return zipResponse(entries(), `${era.slug}${lyricsFormat ? `-${lyricsFormat}` : ""}.zip`);
  });
}
