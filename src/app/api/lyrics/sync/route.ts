import { body, fail, handler, ok, str } from "@/lib/server/http";
import { getSessionUser } from "@/lib/server/auth";
import { hasPermission } from "@/lib/rbac";
import { startAutoSync, lyricsSyncStatus } from "@/lib/server/lyricsSync";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET() {
  return handler(async () => ok({ engine: await lyricsSyncStatus() }));
}

export async function POST(request: Request) {
  return handler(async () => {
    const user = await getSessionUser();
    const data = await body(request);
    const songId = Number(data.songId);
    if (!Number.isFinite(songId)) return fail(400, "Invalid song id.");
    const status = await lyricsSyncStatus();
    if (!status.reachable) {
      return fail(503, `Lumina Sync is not running. Start it on this PC (${status.url}) and try again.`);
    }
    const job = startAutoSync(songId, user ?? {
      id: 0,
      username: "guest",
      email: null,
      display_name: null,
      avatar_path: null,
      bio: "",
      role: "guest",
      permissions_extra: [],
      privacy: {},
      created_at: "",
    });
    const canPublish = Boolean(user && hasPermission(user.role, user.permissions_extra, "lyrics.manage"));
    return ok({ jobId: job.id, willPublish: canPublish, note: str(data.note, 100) });
  });
}
