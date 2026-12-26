import { handler, ok } from "@/lib/server/http";
import { getSessionUser } from "@/lib/server/auth";
import { queryTracks } from "@/lib/server/songs";

export async function GET(request: Request) {
  return handler(async () => {
    const url = new URL(request.url);
    const user = await getSessionUser();
    const tags = url.searchParams.getAll("tag");
    const ids = url.searchParams.getAll("id").map(Number).filter((n) => Number.isFinite(n));
    const result = queryTracks({
      q: url.searchParams.get("q") ?? undefined,
      era: url.searchParams.get("era") ?? undefined,
      eraId: Number(url.searchParams.get("eraId")) || undefined,
      quality: url.searchParams.get("quality") ?? undefined,
      availability: url.searchParams.get("availability") ?? undefined,
      audioStatus: url.searchParams.get("audioStatus") ?? undefined,
      version: url.searchParams.get("version") ?? undefined,
      releaseStatus: url.searchParams.get("releaseStatus") ?? undefined,
      minDuration: Number(url.searchParams.get("minDuration")) || undefined,
      maxDuration: Number(url.searchParams.get("maxDuration")) || undefined,
      tags: tags.length ? tags : undefined,
      sort: url.searchParams.get("sort") ?? undefined,
      allVersions: url.searchParams.get("allVersions") === "1",
      page: Number(url.searchParams.get("page")) || 1,
      limit: Number(url.searchParams.get("limit")) || 60,
      ids: ids.length ? ids : undefined,
      likedBy: url.searchParams.get("liked") === "1" && user ? user.id : undefined,
    });
    return ok(result);
  });
}
