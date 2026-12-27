import { body, fail, handler, ok, str } from "@/lib/server/http";
import { getSessionUser } from "@/lib/server/auth";
import { hasPermission } from "@/lib/rbac";
import { fetchLrclib } from "@/lib/server/lyricsSources";
import { linesToPlain, parseLyricsText, submitLyrics, upsertLyrics } from "@/lib/server/lyrics";

export const dynamic = "force-dynamic";

/**
 * Imports lyrics for a song from LRCLIB. Staff publish directly; other users
 * (and guests) create a pending community submission for admin approval.
 */
export async function POST(request: Request) {
  return handler(async () => {
    const data = await body(request);
    const songId = Number(data.songId);
    const lrclibId = Number(data.id);
    if (!Number.isFinite(songId) || !Number.isFinite(lrclibId)) return fail(400, "Pick a song and a search result.");
    const user = await getSessionUser();
    let item;
    try {
      item = await fetchLrclib(lrclibId);
    } catch (error) {
      return fail(502, error instanceof Error ? error.message : "Could not load that result.");
    }
    const text = item.syncedLyrics || item.plainLyrics;
    const parsed = parseLyricsText(text);
    if (!parsed.lines.length) return fail(422, "LRCLIB returned no usable lyrics.");
    const source = `LRCLIB${parsed.synced ? " (synced)" : ""}${str(data.sourceNote, 40) ? "" : ""}`;
    const canPublish = Boolean(user && hasPermission(user.role, user.permissions_extra, "lyrics.manage"));
    if (canPublish && user) {
      upsertLyrics({
        songId,
        lines: parsed.lines,
        synced: parsed.synced,
        source: `${source}: ${item.artist || "Unknown"} – ${item.title || ""}`.slice(0, 180),
        status: "published",
        updatedBy: user.id,
      });
    } else {
      submitLyrics(songId, user?.id ?? null, parsed.lines, `Imported from LRCLIB: ${item.artist} – ${item.title}`.slice(0, 300), source);
    }
    return ok({
      ok: true,
      applied: canPublish ? "published" : "pending",
      synced: parsed.synced,
      wordTimed: parsed.wordTimed,
      lines: parsed.lines.length,
      preview: linesToPlain(parsed.lines).slice(0, 400),
    });
  });
}
