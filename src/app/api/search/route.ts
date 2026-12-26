import { handler, ok } from "@/lib/server/http";
import { queryTracks, listEras } from "@/lib/server/songs";
import { all } from "@/lib/server/db";

/** Fast suggestion endpoint: tracks, eras and tags for one query. */
export async function GET(request: Request) {
  return handler(async () => {
    const url = new URL(request.url);
    const q = (url.searchParams.get("q") ?? "").trim();
    if (q.length < 1) return ok({ tracks: [], eras: [], tags: [] });
    const tracks = queryTracks({ q, limit: 8, sort: "plays" }).tracks;
    const eras = listEras()
      .filter((era) => era.name.toLowerCase().includes(q.toLowerCase()))
      .slice(0, 4);
    const tags = all<{ tag: string }>(
      `SELECT DISTINCT value AS tag FROM songs, json_each(songs.tags) WHERE LOWER(value) LIKE ? LIMIT 6`,
      [`%${q.toLowerCase()}%`],
    ).map((r) => r.tag);
    return ok({ tracks, eras, tags });
  });
}
