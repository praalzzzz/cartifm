import { body, handler, ok, str } from "@/lib/server/http";
import { getSessionUser } from "@/lib/server/auth";
import { all } from "@/lib/server/db";
import { createRoom } from "@/lib/server/jam";

export const dynamic = "force-dynamic";

export async function GET() {
  return handler(async () => {
    const rooms = all<{ code: string; name: string; host_name: string; created_at: string }>(
      `SELECT code, name, host_name, created_at FROM jam_rooms
        WHERE is_public = 1 AND closed_at IS NULL ORDER BY created_at DESC LIMIT 20`,
    );
    return ok({ rooms });
  });
}

export async function POST(request: Request) {
  return handler(async () => {
    const user = await getSessionUser();
    const data = await body(request);
    const name = str(data.name, 60) || "CartiFM Jam";
    const hostName = user?.username ?? (str(data.hostName, 40) || "Host");
    const { code, settings, id } = createRoom({
      hostId: user?.id ?? null,
      hostName,
      name,
      settings: {
        allowGuestAdd: data.allowGuestAdd !== false,
        allowGuestSkip: Boolean(data.allowGuestSkip),
        allowGuestControl: Boolean(data.allowGuestControl),
        isPublic: Boolean(data.isPublic),
        maxParticipants: Math.min(Math.max(Number(data.maxParticipants) || 12, 2), 40),
      },
    });
    return ok({ room: { id, code, name, settings, hostName } });
  });
}
