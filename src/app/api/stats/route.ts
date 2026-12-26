import { handler, ok } from "@/lib/server/http";
import { getSessionUser } from "@/lib/server/auth";
import { listeningOverview, wrapped } from "@/lib/server/stats";
import { all } from "@/lib/server/db";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return handler(async () => {
    const user = await getSessionUser();
    if (!user) return ok({ signedIn: false });
    const url = new URL(request.url);
    const period = url.searchParams.get("period") === "year" ? "year" : "month";
    const now = new Date();
    const year = Number(url.searchParams.get("year")) || now.getUTCFullYear();
    const month = Number(url.searchParams.get("month")) || now.getUTCMonth() + 1;
    const available = all<{ year: string }>("SELECT DISTINCT substr(played_at, 1, 4) AS year FROM plays WHERE user_id = ? ORDER BY year DESC", [user.id]);
    return ok({
      signedIn: true,
      overview: listeningOverview(user.id),
      wrapped: wrapped(user.id, period, year, month),
      years: available.map((r) => Number(r.year)),
      achievements: achievements(user.id),
    });
  });
}

function achievements(userId: number) {
  const stats = {
    plays: Number(
      (all<{ n: number }>("SELECT COUNT(*) AS n FROM plays WHERE user_id = ?", [userId])[0]?.n ?? 0) as number,
    ),
    likes: Number((all<{ n: number }>("SELECT COUNT(*) AS n FROM likes WHERE user_id = ?", [userId])[0]?.n ?? 0) as number),
    eras: Number((all<{ n: number }>("SELECT COUNT(DISTINCT s.era_id) AS n FROM plays p JOIN songs s ON s.id = p.song_id WHERE p.user_id = ?", [userId])[0]?.n ?? 0) as number),
    playlists: Number((all<{ n: number }>("SELECT COUNT(*) AS n FROM playlists WHERE owner_id = ?", [userId])[0]?.n ?? 0) as number),
  };
  return [
    { key: "first-play", label: "First play", earned: stats.plays >= 1, detail: "Play any recording" },
    { key: "hundred", label: "100 plays", earned: stats.plays >= 100, detail: "Log 100 plays" },
    { key: "thousand", label: "1,000 plays", earned: stats.plays >= 1000, detail: "Log 1,000 plays" },
    { key: "curator", label: "Curator", earned: stats.likes >= 25, detail: "Like 25 songs" },
    { key: "archivist", label: "Archivist", earned: stats.eras >= 5, detail: "Listen across 5 eras" },
    { key: "mixmaker", label: "Mix maker", earned: stats.playlists >= 1, detail: "Create a playlist" },
  ];
}
