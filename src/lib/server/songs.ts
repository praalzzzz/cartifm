import { all, get, json, run } from "./db";
import type { EraSummary, PlayableTrack, Track } from "@/lib/types";

export interface SongRow {
  id: number;
  era_id: number;
  group_key: string;
  version_key: string;
  title: string;
  artist: string | null;
  producers: string;
  features: string;
  alt_titles: string;
  notes: string;
  tags: string;
  recording_type: string | null;
  quality: string | null;
  availability: string | null;
  release_status: string;
  duration_sec: number | null;
  leak_date: string | null;
  file_date: string | null;
  selected_source: string | null;
  audio_status: string;
  play_count: number;
  archived: number;
  created_at: string;
  era_name: string;
  era_slug: string;
  era_accent: string;
  era_cover: string | null;
  version_count: number;
}

const SELECT = `
  SELECT s.id, s.era_id, s.group_key, s.version_key, s.title, s.artist, s.producers, s.features, s.alt_titles,
         s.notes, s.tags, s.recording_type, s.quality, s.availability, s.release_status, s.duration_sec,
         s.leak_date, s.file_date, s.selected_source, s.audio_status, s.play_count, s.archived, s.created_at,
         e.name AS era_name, e.slug AS era_slug, e.accent AS era_accent, e.cover_path AS era_cover,
         (SELECT COUNT(*) FROM songs v WHERE v.group_key = s.group_key AND v.archived = 0) AS version_count
    FROM songs s JOIN eras e ON e.id = s.era_id`;

export function mapTrack(row: SongRow): Track {
  return {
    id: row.id,
    title: row.title,
    artist: row.artist,
    eraId: row.era_id,
    eraName: row.era_name,
    eraSlug: row.era_slug,
    accent: row.era_accent || "#d9482b",
    cover: row.era_cover,
    versionKey: row.version_key,
    versionLabel: versionLabel(row.version_key, row.recording_type, row.availability),
    aliases: json<string[]>(row.alt_titles, []),
    producers: json<string[]>(row.producers, []),
    features: json<string[]>(row.features, []),
    tags: json<string[]>(row.tags, []),
    quality: row.quality,
    availability: row.availability,
    recordingType: row.recording_type,
    releaseStatus: row.release_status,
    durationSec: row.duration_sec,
    leakDate: row.leak_date,
    fileDate: row.file_date,
    notes: row.notes,
    playCount: row.play_count,
    audioStatus: (row.audio_status as Track["audioStatus"]) ?? "unknown",
    selectedSource: row.selected_source,
    hasVersions: Number(row.version_count) > 1,
    versionCount: Number(row.version_count),
    createdAt: row.created_at,
  };
}

export function versionLabel(versionKey: string, type: string | null, availability: string | null): string | null {
  const key = (versionKey || "og").toLowerCase();
  if (key === "og" && !/demo|alt mix|remix|snippet|partial/i.test(`${type ?? ""}${availability ?? ""}`)) return null;
  const map: Record<string, string> = {
    og: "Original",
    master: "Master",
    demo: "Demo",
    snippet: "Snippet",
    partial: "Partial",
    "alt-mix": "Alt Mix",
    remix: "Remix",
    "ref-track": "Reference",
    "self-bounce": "Self-Bounce",
    "stem-edit": "Stem Edit",
    session: "Session",
    rip: "Rip",
  };
  const parts = key.split("+").map((part) => {
    if (map[part]) return map[part];
    if (/^v\d+$/.test(part)) return part.toUpperCase();
    return part.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
  });
  return [...new Set(parts)].join(" · ");
}

export interface TrackQuery {
  q?: string;
  era?: string;
  tags?: string[];
  quality?: string;
  availability?: string;
  audioStatus?: string;
  version?: string;
  releaseStatus?: string;
  minDuration?: number;
  maxDuration?: number;
  sort?: string;
  page?: number;
  limit?: number;
  ids?: number[];
  likedBy?: number;
  unheardBy?: { userId: number | null; sessionKey: string | null };
  eraId?: number;
  excludeIds?: number[];
  /** Show every version of a song instead of only the canonical one. */
  allVersions?: boolean;
  /** Admin only: include recordings that have no streamable audio. */
  includeUnplayable?: boolean;
}

export function queryTracks(params: TrackQuery): { tracks: Track[]; total: number; page: number; pages: number } {
  const where: string[] = ["s.archived = 0"];
  // Songs without a playable audio source are removed from the public catalogue.
  if (!params.includeUnplayable) where.push("s.audio_status = 'ready'");
  if (!params.allVersions) where.push("s.is_canonical = 1");
  const args: unknown[] = [];

  if (params.q) {
    const like = `%${params.q.toLowerCase()}%`;
    where.push(
      `(LOWER(s.title) LIKE ? OR LOWER(s.alt_titles) LIKE ? OR LOWER(s.notes) LIKE ? OR LOWER(e.name) LIKE ? OR LOWER(s.producers) LIKE ? OR LOWER(s.features) LIKE ?)`,
    );
    args.push(like, like, like, like, like, like);
  }
  if (params.era) {
    where.push("e.slug = ?");
    args.push(params.era);
  }
  if (params.eraId) {
    where.push("s.era_id = ?");
    args.push(params.eraId);
  }
  if (params.quality) {
    where.push("s.quality = ?");
    args.push(params.quality);
  }
  if (params.availability) {
    where.push("s.availability = ?");
    args.push(params.availability);
  }
  if (params.audioStatus) {
    where.push("s.audio_status = ?");
    args.push(params.audioStatus);
  }
  if (params.releaseStatus) {
    where.push("s.release_status = ?");
    args.push(params.releaseStatus);
  }
  if (params.version) {
    where.push("LOWER(s.version_key) LIKE ?");
    args.push(`%${params.version.toLowerCase()}%`);
  }
  if (params.minDuration) {
    where.push("s.duration_sec >= ?");
    args.push(params.minDuration);
  }
  if (params.maxDuration) {
    where.push("s.duration_sec <= ?");
    args.push(params.maxDuration);
  }
  if (params.ids?.length) {
    where.push(`s.id IN (${params.ids.map(() => "?").join(",")})`);
    args.push(...params.ids);
  }
  if (params.excludeIds?.length) {
    where.push(`s.id NOT IN (${params.excludeIds.map(() => "?").join(",")})`);
    args.push(...params.excludeIds);
  }
  if (params.tags?.length) {
    for (const tag of params.tags) {
      where.push("LOWER(s.tags) LIKE ?");
      args.push(`%${tag.toLowerCase()}%`);
    }
  }
  if (params.likedBy) {
    where.push("s.id IN (SELECT song_id FROM likes WHERE user_id = ?)");
    args.push(params.likedBy);
  }
  if (params.unheardBy) {
    if (params.unheardBy.userId) {
      where.push("s.id NOT IN (SELECT song_id FROM plays WHERE user_id = ?)");
      args.push(params.unheardBy.userId);
    } else if (params.unheardBy.sessionKey) {
      where.push("s.id NOT IN (SELECT song_id FROM plays WHERE session_key = ?)");
      args.push(params.unheardBy.sessionKey);
    }
  }

  const sortMap: Record<string, string> = {
    recent: "s.created_at DESC, s.id DESC",
    plays: "s.play_count DESC, s.id ASC",
    title: "s.title COLLATE NOCASE ASC",
    duration: "s.duration_sec DESC NULLS LAST",
    added: "s.leak_date DESC NULLS LAST",
    era: "e.sort_order ASC, s.title COLLATE NOCASE ASC",
  };
  const order = sortMap[params.sort ?? "recent"] ?? sortMap.recent;
  const limit = Math.min(Math.max(params.limit ?? 60, 1), 500);
  const page = Math.max(params.page ?? 1, 1);
  const offset = (page - 1) * limit;

  const total = get<{ n: number }>(
    `SELECT COUNT(*) AS n FROM songs s JOIN eras e ON e.id = s.era_id WHERE ${where.join(" AND ")}`,
    args,
  )?.n ?? 0;

  const rows = all<SongRow>(`${SELECT} WHERE ${where.join(" AND ")} ORDER BY ${order} LIMIT ? OFFSET ?`, [...args, limit, offset]);
  return { tracks: rows.map(mapTrack), total, page, pages: Math.max(1, Math.ceil(total / limit)) };
}

export function getTrackById(id: number): Track | null {
  const row = get<SongRow>(`${SELECT} WHERE s.id = ?`, [id]);
  return row ? mapTrack(row) : null;
}

export function getVersions(id: number): Track[] {
  const row = get<SongRow>(`${SELECT} WHERE s.id = ?`, [id]);
  if (!row) return [];
  const rows = all<SongRow>(`${SELECT} WHERE s.group_key = ? AND s.archived = 0 ORDER BY s.duration_sec DESC`, [row.group_key]);
  return rows.map(mapTrack);
}

export function getPlayable(id: number): PlayableTrack | null {
  const row = get<SongRow & { external: string }>(
    `${SELECT.replace("s.created_at,", "s.created_at,")} WHERE s.id = ?`,
    [id],
  );
  if (!row) return null;
  const sources = all<{ tracker: string; audio_url: string | null; source_url: string; quality: string | null; availability: string | null }>(
    "SELECT tracker, audio_url, source_url, quality, availability FROM song_sources WHERE song_id = ? AND audio_url IS NOT NULL",
    [id],
  );

  // Preferred source first, the other tracker second. This is the persisted
  // selection plus automatic fallback.
  const preferred = row.selected_source;
  const ordered = [...sources].sort((a, b) => {
    if (a.tracker === preferred) return -1;
    if (b.tracker === preferred) return 1;
    return a.tracker.localeCompare(b.tracker);
  });

  const externalLinks = all<{ tracker: string; source_url: string }>(
    "SELECT tracker, source_url FROM song_sources WHERE song_id = ? AND audio_url IS NULL",
    [id],
  ).map((s) => ({ tracker: s.tracker, url: s.source_url }));

  return {
    id: row.id,
    title: row.title,
    artist: row.artist,
    eraName: row.era_name,
    eraSlug: row.era_slug,
    accent: row.era_accent || "#d9482b",
    cover: row.era_cover,
    versionLabel: versionLabel(row.version_key, row.recording_type, row.availability),
    quality: row.quality,
    availability: row.availability,
    durationSec: row.duration_sec,
    tags: json<string[]>(row.tags, []),
    sources: ordered.map((s) => ({ tracker: s.tracker, url: s.audio_url!, quality: s.quality, availability: s.availability })),
    selectedSource: row.selected_source,
    audioStatus: row.audio_status,
    externalLinks,
  };
}

export function listEras(): EraSummary[] {
  const rows = all<{
    id: number;
    slug: string;
    name: string;
    description: string;
    period_start: string | null;
    period_end: string | null;
    accent: string;
    cover_path: string | null;
    track_count: number;
    playable_count: number;
    duration: number | null;
  }>(
    `SELECT e.id, e.slug, e.name, e.description, e.period_start, e.period_end, e.accent, e.cover_path,
            COUNT(s.id) AS track_count,
            SUM(CASE WHEN s.audio_status = 'ready' THEN 1 ELSE 0 END) AS playable_count,
            SUM(s.duration_sec) AS duration
       FROM eras e
       LEFT JOIN songs s ON s.era_id = e.id AND s.archived = 0 AND s.is_canonical = 1 AND s.audio_status = 'ready'
      WHERE e.is_hidden = 0
      GROUP BY e.id
      ORDER BY e.sort_order ASC, e.name ASC`,
  );
  return rows.map((row) => ({
    id: row.id,
    slug: row.slug,
    name: row.name,
    description: row.description,
    periodStart: row.period_start,
    periodEnd: row.period_end,
    accent: row.accent || "#d9482b",
    cover: row.cover_path,
    trackCount: Number(row.track_count ?? 0),
    playableCount: Number(row.playable_count ?? 0),
    totalDurationSec: Number(row.duration ?? 0),
  }));
}

export function getEraBySlug(slug: string) {
  return get<{ id: number; slug: string; name: string; description: string; period_start: string | null; period_end: string | null; accent: string; cover_path: string | null; is_hidden: number; manual: number }>(
    "SELECT * FROM eras WHERE slug = ?",
    [slug],
  );
}

export function topTracksForEra(eraId: number, limit = 5): Track[] {
  const rows = all<SongRow>(`${SELECT} WHERE s.archived = 0 AND s.is_canonical = 1 AND s.era_id = ? ORDER BY s.play_count DESC, s.id ASC LIMIT ?`, [eraId, limit]);
  return rows.map(mapTrack);
}

export function relatedEras(eraId: number, limit = 4): EraSummary[] {
  const era = get<{ sort_order: number }>("SELECT sort_order FROM eras WHERE id = ?", [eraId]);
  const eras = listEras().filter((e) => e.id !== eraId);
  return eras
    .sort((a, b) => {
      const da = Math.abs(Number(a.periodStart ?? 9999) - Number(era?.sort_order ?? 0));
      const db = Math.abs(Number(b.periodStart ?? 9999) - Number(era?.sort_order ?? 0));
      return da - db || b.trackCount - a.trackCount;
    })
    .slice(0, limit);
}

export function recordPlay(input: {
  songId: number;
  userId: number | null;
  sessionKey: string | null;
  msPlayed: number;
  completed: boolean;
  source: string;
  device: string;
}) {
  run("INSERT INTO plays (user_id, session_key, song_id, ms_played, completed, source, device) VALUES (?, ?, ?, ?, ?, ?, ?)", [
    input.userId,
    input.sessionKey,
    input.songId,
    Math.max(0, Math.round(input.msPlayed)),
    input.completed ? 1 : 0,
    input.source,
    input.device,
  ]);
  run("UPDATE songs SET play_count = play_count + 1 WHERE id = ?", [input.songId]);
}

export function recentlyPlayed(userId: number | null, sessionKey: string | null, limit = 12): Track[] {
  if (userId) {
    const rows = all<SongRow>(
      `${SELECT} WHERE s.archived = 0 AND s.is_canonical = 1 AND s.id IN (SELECT song_id FROM plays WHERE user_id = ? ORDER BY played_at DESC LIMIT 40)
       ORDER BY s.play_count DESC LIMIT ?`,
      [userId, limit],
    );
    return rows.map(mapTrack);
  }
  if (sessionKey) {
    const ids = all<{ song_id: number }>("SELECT song_id FROM plays WHERE session_key = ? ORDER BY played_at DESC LIMIT ?", [sessionKey, limit]);
    return ids.map((r) => getTrackById(r.song_id)).filter((t): t is Track => Boolean(t));
  }
  return [];
}

export function likesFor(userId: number): number[] {
  return all<{ song_id: number }>("SELECT song_id FROM likes WHERE user_id = ?", [userId]).map((r) => r.song_id);
}

export function toggleLike(userId: number, songId: number): number[] {
  const existing = get("SELECT 1 FROM likes WHERE user_id = ? AND song_id = ?", [userId, songId]);
  if (existing) run("DELETE FROM likes WHERE user_id = ? AND song_id = ?", [userId, songId]);
  else run("INSERT INTO likes (user_id, song_id) VALUES (?, ?)", [userId, songId]);
  return likesFor(userId);
}
