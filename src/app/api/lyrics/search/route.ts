import { fail, handler, ok, str } from "@/lib/server/http";
import { searchLrclib } from "@/lib/server/lyricsSources";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return handler(async () => {
    const url = new URL(request.url);
    const title = str(url.searchParams.get("title"), 120);
    const artist = str(url.searchParams.get("artist"), 120);
    const query = str(url.searchParams.get("q"), 120);
    if (!title && !artist && !query) return fail(400, "Type a song title to search.");
    try {
      const results = await searchLrclib({ title: title || undefined, artist: artist || undefined, query: query || undefined });
      return ok({ source: "LRCLIB", results });
    } catch (error) {
      return fail(502, error instanceof Error ? error.message : "Lyrics search failed.");
    }
  });
}
