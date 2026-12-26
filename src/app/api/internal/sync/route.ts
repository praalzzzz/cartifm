import { fail, handler, ok } from "@/lib/server/http";
import { syncTrackers } from "@/lib/server/importer";

/**
 * Background synchronization entry point used by the server scheduler.
 * Protected by APP_SECRET, so it is never reachable without the secret.
 */
export async function POST(request: Request) {
  return handler(async () => {
    const token = request.headers.get("x-internal-token") ?? "";
    const secret = process.env.APP_SECRET ?? "";
    if (!secret || token !== secret) return fail(403, "Not allowed.");
    const result = await syncTrackers("auto");
    return ok({ status: result.status, added: result.added, updated: result.updated, errors: result.errors });
  });
}
