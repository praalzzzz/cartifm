import { fail, handler, ok } from "@/lib/server/http";
import { getEraBySlug, queryTracks, relatedEras, topTracksForEra } from "@/lib/server/songs";
import { getSessionUser } from "@/lib/server/auth";

export async function GET(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  return handler(async () => {
    const { slug } = await params;
    const era = getEraBySlug(slug);
    if (!era) return fail(404, "Era not found.");
    const url = new URL(request.url);
    const user = await getSessionUser();
    const tracks = queryTracks({
      era: slug,
      sort: url.searchParams.get("sort") ?? "era",
      allVersions: url.searchParams.get("allVersions") === "1",
      page: Number(url.searchParams.get("page")) || 1,
      limit: Number(url.searchParams.get("limit")) || 200,
      tags: url.searchParams.getAll("tag").length ? url.searchParams.getAll("tag") : undefined,
      quality: url.searchParams.get("quality") ?? undefined,
    });
    return ok({
      era: {
        id: era.id,
        slug: era.slug,
        name: era.name,
        description: era.description,
        periodStart: era.period_start,
        periodEnd: era.period_end,
        accent: era.accent,
        cover: era.cover_path,
      },
      tracks: tracks.tracks,
      total: tracks.total,
      top: topTracksForEra(era.id, 5),
      related: relatedEras(era.id, 4),
      favorited: user
        ? Boolean((await import("@/lib/server/db")).get("SELECT 1 FROM era_favorites WHERE user_id = ? AND era_id = ?", [user.id, era.id]))
        : false,
    });
  });
}
