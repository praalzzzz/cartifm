import { handler, ok } from "@/lib/server/http";
import { listEras } from "@/lib/server/songs";

export async function GET() {
  return handler(async () => ok({ eras: listEras() }));
}
