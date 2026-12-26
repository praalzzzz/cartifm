import crypto from "node:crypto";
import { all, get, run } from "./db";
import { getTrackById } from "./songs";

/**
 * Last.fm scrobbling. Requires LASTFM_API_KEY and LASTFM_API_SECRET.
 * The desktop/browser client only ever sees the auth URL; the shared secret
 * stays on the server.
 */

const API = "https://ws.audioscrobbler.com/2.0/";

function sign(params: Record<string, string>): string {
  const secret = process.env.LASTFM_API_SECRET ?? "";
  const keys = Object.keys(params).sort();
  let base = "";
  for (const key of keys) base += key + params[key];
  return crypto.createHash("md5").update(base + secret).digest("hex");
}

export function lastfmConfigured(): boolean {
  return Boolean(process.env.LASTFM_API_KEY && process.env.LASTFM_API_SECRET);
}

export function authUrl(callback: string): string | null {
  if (!lastfmConfigured()) return null;
  return `https://www.last.fm/api/auth/?api_key=${encodeURIComponent(process.env.LASTFM_API_KEY!)}&cb=${encodeURIComponent(callback)}`;
}

export async function completeAuth(token: string): Promise<{ ok: boolean; sessionKey?: string; username?: string; error?: string }> {
  if (!lastfmConfigured()) return { ok: false, error: "Last.fm keys are not configured on this server." };
  const params: Record<string, string> = {
    method: "auth.getSession",
    api_key: process.env.LASTFM_API_KEY!,
    token,
  };
  params.api_sig = sign(params);
  params.format = "json";
  const res = await fetch(`${API}?${new URLSearchParams(params)}`, { cache: "no-store" });
  const data = (await res.json().catch(() => ({}))) as { session?: { key: string; name: string }; error?: number; message?: string };
  if (!res.ok || !data.session) return { ok: false, error: data.message ?? "Last.fm rejected the token." };
  return { ok: true, sessionKey: data.session.key, username: data.session.name };
}

export function saveIntegration(userId: number, username: string, sessionKey: string) {
  run(
    `INSERT INTO integrations (user_id, provider, username, secret, enabled) VALUES (?, 'lastfm', ?, ?, 1)
     ON CONFLICT(user_id, provider) DO UPDATE SET username = excluded.username, secret = excluded.secret, enabled = 1`,
    [userId, username, sessionKey],
  );
}

export function getIntegration(userId: number) {
  return get<{ username: string | null; secret: string | null; enabled: number }>(
    "SELECT username, secret, enabled FROM integrations WHERE user_id = ? AND provider = 'lastfm'",
    [userId],
  );
}

export function disconnect(userId: number) {
  run("DELETE FROM integrations WHERE user_id = ? AND provider = 'lastfm'", [userId]);
}

export function queueScrobble(userId: number, songId: number, longEnough: boolean) {
  const integration = getIntegration(userId);
  if (!integration || !integration.enabled) return;
  if (!longEnough) return;
  const playedAt = new Date().toISOString();
  try {
    run("INSERT OR IGNORE INTO scrobbles (user_id, song_id, played_at) VALUES (?, ?, ?)", [userId, songId, playedAt]);
  } catch {
    /* duplicate scrobble ignored */
  }
}

async function call(userId: number, method: string, extra: Record<string, string>) {
  const integration = getIntegration(userId);
  if (!integration?.secret || !lastfmConfigured()) return { ok: false, error: "Last.fm is not connected." };
  const params: Record<string, string> = {
    method,
    api_key: process.env.LASTFM_API_KEY!,
    sk: integration.secret,
    ...extra,
  };
  params.api_sig = sign(params);
  params.format = "json";
  const res = await fetch(API, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(params),
  });
  const data = (await res.json().catch(() => ({}))) as { error?: number; message?: string; scrobbles?: { accepted: number; ignored: number } };
  if (data.error) return { ok: false, error: data.message ?? "Last.fm error" };
  return { ok: true, data };
}

export async function sendNowPlaying(userId: number, songId: number) {
  const track = getTrackById(songId);
  if (!track) return { ok: false };
  return call(userId, "track.updateNowPlaying", {
    artist: track.artist || "Playboi Carti",
    track: track.title,
    album: track.eraName,
    duration: String(track.durationSec ?? 0),
  });
}

export async function flushScrobbles(userId: number, limit = 20) {
  const pending = all<{ id: number; song_id: number; played_at: string; attempts: number }>(
    "SELECT id, song_id, played_at, attempts FROM scrobbles WHERE user_id = ? AND status = 'pending' ORDER BY id ASC LIMIT ?",
    [userId, limit],
  );
  let sent = 0;
  for (const row of pending) {
    const track = getTrackById(row.song_id);
    if (!track) {
      run("UPDATE scrobbles SET status = 'failed', error = 'Track removed' WHERE id = ?", [row.id]);
      continue;
    }
    const timestamp = String(Math.floor(new Date(row.played_at).getTime() / 1000));
    const result = await call(userId, "track.scrobble", {
      artist: track.artist || "Playboi Carti",
      track: track.title,
      album: track.eraName,
      timestamp,
      duration: String(track.durationSec ?? 0),
    });
    if (result.ok) {
      run("UPDATE scrobbles SET status = 'sent' WHERE id = ?", [row.id]);
      sent++;
    } else {
      run("UPDATE scrobbles SET status = CASE WHEN attempts >= 4 THEN 'failed' ELSE 'pending' END, attempts = attempts + 1, error = ? WHERE id = ?", [
        result.error ?? "unknown",
        row.id,
      ]);
    }
  }
  return { sent, remaining: pending.length - sent };
}

export function scrobbleHistory(userId: number, limit = 50) {
  return all(
    `SELECT sc.id, sc.played_at, sc.status, sc.error, s.title, e.name AS era
       FROM scrobbles sc JOIN songs s ON s.id = sc.song_id JOIN eras e ON e.id = s.era_id
      WHERE sc.user_id = ? ORDER BY sc.id DESC LIMIT ?`,
    [userId, limit],
  );
}
