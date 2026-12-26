import { body, handler, ok, str } from "@/lib/server/http";
import { get, run } from "@/lib/server/db";

/**
 * The player reports which source actually played, so a broken primary source
 * becomes a persisted fallback instead of being retried on the next load.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handler(async () => {
    const id = Number((await params).id);
    if (!Number.isFinite(id)) return ok({ ok: false });
    const data = await body(request).catch(() => ({}) as Record<string, unknown>);
    const url = str(data.url, 500);
    if (!url) return ok({ ok: true });
    const source = get<{ tracker: string }>("SELECT tracker FROM song_sources WHERE song_id = ? AND audio_url = ?", [id, url]);
    if (source) {
      run("UPDATE songs SET selected_source = ?, source_locked = 0, updated_at = datetime('now') WHERE id = ?", [source.tracker, id]);
    }
    return ok({ ok: true });
  });
}
