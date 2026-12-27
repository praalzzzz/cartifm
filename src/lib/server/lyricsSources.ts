/**
 * Public lyrics databases. LRCLIB (lrclib.net) is a free, open community
 * database with a public JSON API and no key. It returns both plain and
 * line-synced lyrics (LRC).
 */

const LRCLIB_API = "https://lrclib.net/api";
const USER_AGENT = "CartiFM/1.0 (https://cartifm.vercel.app)";

export interface LyricsSearchResult {
  id: number;
  title: string;
  artist: string;
  album: string;
  duration: number | null;
  synced: boolean;
  instrumental: boolean;
}

interface LrclibItem {
  id?: number;
  trackName?: string;
  artistName?: string;
  albumName?: string;
  duration?: number;
  syncedLyrics?: string | null;
  plainLyrics?: string | null;
  instrumental?: boolean;
}

export async function searchLrclib(input: { title?: string; artist?: string; query?: string }): Promise<LyricsSearchResult[]> {
  const title = (input.title ?? "").trim();
  const artist = (input.artist ?? "").trim();
  const params = new URLSearchParams();
  if (title && artist) {
    params.set("track_name", title);
    params.set("artist_name", artist);
  } else if (title) {
    params.set("track_name", title);
  } else {
    params.set("q", (input.query ?? `${title} ${artist}`).trim());
  }
  if (![...params.values()].some((value) => value.trim())) return [];
  const res = await fetch(`${LRCLIB_API}/search?${params.toString()}`, {
    headers: { "user-agent": USER_AGENT, accept: "application/json" },
    signal: AbortSignal.timeout(12_000),
  });
  if (!res.ok) throw new Error(`LRCLIB search failed (${res.status})`);
  const data = (await res.json()) as LrclibItem[];
  return (Array.isArray(data) ? data : [])
    .filter((item) => item.trackName)
    .slice(0, 12)
    .map((item) => ({
      id: Number(item.id ?? 0),
      title: item.trackName ?? "",
      artist: item.artistName ?? "",
      album: item.albumName ?? "",
      duration: typeof item.duration === "number" ? item.duration : null,
      synced: Boolean(item.syncedLyrics),
      instrumental: Boolean(item.instrumental),
    }));
}

export async function fetchLrclib(id: number): Promise<{ title: string; artist: string; syncedLyrics: string; plainLyrics: string }> {
  if (!Number.isFinite(id) || id <= 0) throw new Error("Invalid LRCLIB result id.");
  const res = await fetch(`${LRCLIB_API}/get/${id}`, {
    headers: { "user-agent": USER_AGENT, accept: "application/json" },
    signal: AbortSignal.timeout(12_000),
  });
  if (!res.ok) throw new Error(`LRCLIB lookup failed (${res.status})`);
  const data = (await res.json()) as LrclibItem;
  if (data.instrumental) throw new Error("LRCLIB marks this song as instrumental.");
  const synced = (data.syncedLyrics ?? "").trim();
  const plain = (data.plainLyrics ?? "").trim();
  if (!synced && !plain) throw new Error("LRCLIB has no lyrics for this song.");
  return {
    title: data.trackName ?? "",
    artist: data.artistName ?? "",
    syncedLyrics: synced,
    plainLyrics: plain,
  };
}
