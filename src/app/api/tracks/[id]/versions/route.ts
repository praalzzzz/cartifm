import { handler, ok } from "@/lib/server/http";
import { getVersions } from "@/lib/server/songs";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handler(async () => {
    const id = Number((await params).id);
    return ok({ versions: Number.isFinite(id) ? getVersions(id) : [] });
  });
}
