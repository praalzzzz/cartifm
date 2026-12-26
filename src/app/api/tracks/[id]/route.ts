import { fail, handler, ok } from "@/lib/server/http";
import { getTrackById, getVersions, getPlayable } from "@/lib/server/songs";
import { getLyricsFor } from "@/lib/server/lyrics";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handler(async () => {
    const id = Number((await params).id);
    if (!Number.isFinite(id)) return fail(400, "Invalid track id.");
    const track = getTrackById(id);
    if (!track) return fail(404, "Track not found.");
    return ok({
      track,
      versions: getVersions(id),
      playable: getPlayable(id),
      lyrics: getLyricsFor(id),
    });
  });
}
