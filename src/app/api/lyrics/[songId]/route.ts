import { body, fail, handler, ok, str } from "@/lib/server/http";
import { getSessionUser } from "@/lib/server/auth";
import { getLyricsFor, submitLyrics, parseLyricsText } from "@/lib/server/lyrics";

export async function GET(_request: Request, { params }: { params: Promise<{ songId: string }> }) {
  return handler(async () => {
    const songId = Number((await params).songId);
    if (!Number.isFinite(songId)) return fail(400, "Invalid song id.");
    return ok({ lyrics: getLyricsFor(songId) });
  });
}

/**
 * Community lyrics submission. Users can paste LRC (with or without word
 * timing) or plain text. Everything goes to lyric_submissions and waits for an
 * admin or moderator to approve it.
 */
export async function POST(request: Request, { params }: { params: Promise<{ songId: string }> }) {
  return handler(async () => {
    const songId = Number((await params).songId);
    if (!Number.isFinite(songId)) return fail(400, "Invalid song id.");
    const user = await getSessionUser();
    const data = await body(request);
    // TTML files with word timing are much larger than LRC files.
    const text = str(data.text, 400000);
    if (text.length < 5) return fail(400, "The lyrics are empty.");
    const source = str(data.source, 60) || "Community";
    const parsed = parseLyricsText(text);
    if (!parsed.lines.some((line) => line.text.trim())) return fail(400, "The lyrics are empty.");
    submitLyrics(songId, user?.id ?? null, parsed.lines, str(data.note, 300), source);
    return ok({
      ok: true,
      synced: parsed.synced,
      wordTimed: parsed.wordTimed,
      lines: parsed.lines.length,
      message: "Submitted for admin approval.",
    });
  });
}
