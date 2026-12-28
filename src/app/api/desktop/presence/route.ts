import { body, handler, ok, str } from "@/lib/server/http";

/**
 * Desktop presence bridge. The web player posts what it is playing here; the
 * Electron shell polls it and forwards the state to Discord Rich Presence over
 * the local Discord IPC socket. The desktop shell also reports its connection
 * status back with PUT.
 */

export interface PresenceState {
  clientId: string;
  enabled: boolean;
  details: string;
  state: string;
  playing: boolean;
  startedAt: number | null;
  endsAt: number | null;
  cover: string;
  siteUrl: string;
  updatedAt: number;
  discord: {
    connected: boolean;
    error: string | null;
    updatedAt: number;
  };
}

declare global {
  // eslint-disable-next-line no-var
  var __cartifmPresence: PresenceState | undefined;
}

function current(): PresenceState {
  if (!globalThis.__cartifmPresence) {
    globalThis.__cartifmPresence = {
      clientId: "",
      enabled: false,
      details: "",
      state: "",
      playing: false,
      startedAt: null,
      endsAt: null,
      cover: "",
      siteUrl: "",
      updatedAt: 0,
      discord: { connected: false, error: null, updatedAt: 0 },
    };
  }
  return globalThis.__cartifmPresence;
}

export const dynamic = "force-dynamic";

export async function GET() {
  return handler(async () => ok(current()));
}

export async function POST(request: Request) {
  return handler(async () => {
    const data = await body(request);
    const state = current();
    state.clientId = str(data.clientId, 40).replace(/[^0-9]/g, "");
    state.enabled = Boolean(data.enabled);
    state.details = str(data.details, 128);
    state.state = str(data.state, 128);
    state.playing = Boolean(data.playing);
    state.startedAt = Number.isFinite(Number(data.startedAt)) ? Number(data.startedAt) : null;
    state.endsAt = Number.isFinite(Number(data.endsAt)) ? Number(data.endsAt) : null;
    state.cover = str(data.cover, 500);
    state.siteUrl = str(data.siteUrl, 200);
    state.updatedAt = Date.now();
    return ok({ ok: true });
  });
}

export async function PUT(request: Request) {
  return handler(async () => {
    const data = await body(request);
    const state = current();
    state.discord = {
      connected: Boolean(data.connected),
      error: data.error ? str(data.error, 200) : null,
      updatedAt: Date.now(),
    };
    return ok({ ok: true });
  });
}
