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

export async function POST(request: Request, { params }: { params: Promise<{ songId: string }> }) {
  return handler(async () => {
    const songId = Number((await params).songId);
    if (!Number.isFinite(songId)) return fail(400, "Invalid song id.");
    const user = await getSessionUser();
    const data = await body(request);
    const text = str(data.text, 20000);
    if (text.length < 5) return fail(400, "The correction is empty.");
    const parsed = parseLyricsText(text);
    submitLyrics(songId, user?.id ?? null, parsed.lines, str(data.note, 300));
    return ok({ ok: true, message: "Correction sent to moderators." });
  });
}
