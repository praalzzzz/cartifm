import { handler, ok } from "@/lib/server/http";
import { get } from "@/lib/server/db";

export async function GET() {
  return handler(async () => {
    const songs = get<{ n: number }>("SELECT COUNT(*) AS n FROM songs WHERE archived = 0")?.n ?? 0;
    const plays = get<{ n: number }>("SELECT COUNT(*) AS n FROM plays")?.n ?? 0;
    return ok({ status: "ok", songs, plays, time: new Date().toISOString() });
  });
}
