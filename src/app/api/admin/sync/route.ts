import { handler, ok } from "@/lib/server/http";
import { audit, requirePermission } from "@/lib/server/auth";
import { lastSync, syncRuns, syncTrackers } from "@/lib/server/importer";
import { get } from "@/lib/server/db";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

export async function GET() {
  return handler(async () => {
    await requirePermission("tracker.read");
    const state = get<{ value: string }>("SELECT value FROM tracker_state WHERE key = 'last_sync'");
    return ok({ last: lastSync(), runs: syncRuns(15), lastSyncAt: state?.value ?? null });
  });
}

export async function POST() {
  return handler(async () => {
    const user = await requirePermission("tracker.sync");
    const result = await syncTrackers("manual");
    audit(user.id, "tracker.sync", "trackers", JSON.stringify({ added: result.added, updated: result.updated, errors: result.errors.length }));
    return ok(result);
  });
}
