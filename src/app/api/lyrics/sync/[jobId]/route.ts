import { fail, handler, ok } from "@/lib/server/http";
import { getSyncJob } from "@/lib/server/lyricsSync";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: Promise<{ jobId: string }> }) {
  return handler(async () => {
    const job = getSyncJob((await params).jobId);
    if (!job) return fail(404, "Sync job not found.");
    return ok({ job });
  });
}
