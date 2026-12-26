import { body, fail, handler, ok, str } from "@/lib/server/http";
import { getSessionUser, requireUser } from "@/lib/server/auth";
import { run } from "@/lib/server/db";
import {
  authUrl,
  completeAuth,
  disconnect,
  flushScrobbles,
  getIntegration,
  lastfmConfigured,
  saveIntegration,
  scrobbleHistory,
} from "@/lib/server/lastfm";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return handler(async () => {
    const origin = new URL(request.url).origin;
    const user = await getSessionUser();
    const integration = user ? getIntegration(user.id) : null;
    return ok({
      configured: lastfmConfigured(),
      connected: Boolean(integration?.secret),
      enabled: Boolean(integration?.enabled),
      username: integration?.username ?? null,
      authUrl: lastfmConfigured() ? authUrl(`${origin}/settings?lastfm=1`) : null,
      history: user && integration ? scrobbleHistory(user.id, 30) : [],
    });
  });
}

export async function POST(request: Request) {
  return handler(async () => {
    const user = await requireUser();
    const data = await body(request);
    const token = str(data.token, 200);
    if (!token) return fail(400, "Missing Last.fm token.");
    const result = await completeAuth(token);
    if (!result.ok || !result.sessionKey || !result.username) return fail(400, result.error ?? "Last.fm authorisation failed.");
    saveIntegration(user.id, result.username, result.sessionKey);
    await flushScrobbles(user.id, 5);
    return ok({ ok: true, username: result.username });
  });
}

export async function PATCH(request: Request) {
  return handler(async () => {
    const user = await requireUser();
    const data = await body(request);
    run("UPDATE integrations SET enabled = ? WHERE user_id = ? AND provider = 'lastfm'", [data.enabled ? 1 : 0, user.id]);
    if (data.enabled) await flushScrobbles(user.id, 5);
    return ok({ ok: true });
  });
}

export async function DELETE() {
  return handler(async () => {
    const user = await requireUser();
    disconnect(user.id);
    run("DELETE FROM scrobbles WHERE user_id = ? AND status = 'pending'", [user.id]);
    return ok({ ok: true });
  });
}
