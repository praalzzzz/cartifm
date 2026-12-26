import { body, fail, handler, ok, str } from "@/lib/server/http";
import { getSessionUser } from "@/lib/server/auth";
import { all } from "@/lib/server/db";
import { buildTaste, djSession, logFeedback, recommend } from "@/lib/server/recommend";
import { getTrackById } from "@/lib/server/songs";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return handler(async () => {
    const url = new URL(request.url);
    const user = await getSessionUser();
    const taste = buildTaste(user?.id ?? null, str(url.searchParams.get("guest"), 64) || null);
    const minutes = Number(url.searchParams.get("minutes")) || 30;
    const session = djSession(taste, {
      minutes,
      eraSlug: url.searchParams.get("era") ?? undefined,
      discovery: url.searchParams.get("mode") === "discover",
      aggressive: url.searchParams.get("mood") === "aggressive",
      chill: url.searchParams.get("mood") === "chill",
    });
    const recentFeedback = user
      ? all("SELECT action, song_id FROM dj_feedback WHERE user_id = ? ORDER BY id DESC LIMIT 10", [user.id])
      : [];
    const similar =
      url.searchParams.get("seed") && Number(url.searchParams.get("seed")) > 0
        ? recommend(taste, { limit: 12, exclude: new Set([Number(url.searchParams.get("seed"))]) })
        : [];
    return ok({ session, feedback: recentFeedback, similar, hasSignal: taste.hasSignal });
  });
}

export async function POST(request: Request) {
  return handler(async () => {
    const user = await getSessionUser();
    const data = await body(request);
    const action = str(data.action, 20);
    if (!["more", "less", "era", "avoid", "surprise", "discover", "reset"].includes(action)) return fail(400, "Unknown action.");
    const songId = Number(data.songId) || null;
    const track = songId ? getTrackById(songId) : null;
    if (action === "reset" && user) {
      const { run } = await import("@/lib/server/db");
      run("DELETE FROM dj_feedback WHERE user_id = ?", [user.id]);
    } else {
      logFeedback({
        userId: user?.id ?? null,
        sessionKey: str(data.guest, 64) || null,
        action,
        songId,
        eraId: track?.eraId ?? (Number(data.eraId) || null),
      });
    }
    return ok({ ok: true });
  });
}
