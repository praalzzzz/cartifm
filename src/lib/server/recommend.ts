import { all, get, json, run } from "./db";
import { mapTrack, type SongRow } from "./songs";
import type { Track } from "@/lib/types";

/**
 * Recommendation engine. Every signal comes from stored user behaviour:
 * plays (with duration and completion), skips, likes, era favorites, ratings
 * and explicit DJ feedback. No paid API is required.
 */

export interface Taste {
  userId: number | null;
  sessionKey: string | null;
  eraScores: Map<number, number>;
  tagScores: Map<string, number>;
  likedIds: Set<number>;
  playedIds: Set<number>;
  skippedIds: Set<number>;
  playedCounts: Map<number, number>;
  topEraIds: number[];
  totalPlays: number;
  hasSignal: boolean;
}

const SELECT_FIELDS = `
  s.id, s.era_id, s.group_key, s.version_key, s.title, s.artist, s.producers, s.features, s.alt_titles,
  s.notes, s.tags, s.recording_type, s.quality, s.availability, s.release_status, s.duration_sec,
  s.leak_date, s.file_date, s.selected_source, s.audio_status, s.play_count, s.archived, s.created_at,
  e.name AS era_name, e.slug AS era_slug, e.accent AS era_accent, e.cover_path AS era_cover, 1 AS version_count`;

export function buildTaste(userId: number | null, sessionKey: string | null): Taste {
  const eraScores = new Map<number, number>();
  const tagScores = new Map<string, number>();
  const likedIds = new Set<number>();
  const playedIds = new Set<number>();
  const skippedIds = new Set<number>();
  const playedCounts = new Map<number, number>();

  if (userId) {
    for (const row of all<{ song_id: number }>("SELECT song_id FROM likes WHERE user_id = ?", [userId])) likedIds.add(row.song_id);
    for (const row of all<{ era_id: number }>("SELECT era_id FROM era_favorites WHERE user_id = ?", [userId])) {
      eraScores.set(row.era_id, (eraScores.get(row.era_id) ?? 0) + 6);
    }
  }

  const playWhere = userId ? "p.user_id = ?" : "p.session_key = ?";
  const playKey = userId ?? sessionKey;
  const plays =
    playKey == null
      ? []
      : all<{ song_id: number; era_id: number; tags: string; ms_played: number; completed: number; skipped: number }>(
          `SELECT p.song_id, s.era_id, s.tags, p.ms_played, p.completed, p.skipped
             FROM plays p JOIN songs s ON s.id = p.song_id
            WHERE ${playWhere} ORDER BY p.played_at DESC LIMIT 600`,
          [playKey],
        );

  plays.forEach((play, index) => {
    const recency = Math.max(0.15, 1 - index / 400);
    const weight = (play.completed ? 1.4 : 1) * recency;
    eraScores.set(play.era_id, (eraScores.get(play.era_id) ?? 0) + weight);
    for (const tag of json<string[]>(play.tags, [])) {
      tagScores.set(tag, (tagScores.get(tag) ?? 0) + weight * 0.5);
    }
    playedIds.add(play.song_id);
    playedCounts.set(play.song_id, (playedCounts.get(play.song_id) ?? 0) + 1);
    if (play.skipped) skippedIds.add(play.song_id);
  });

  if (userId) {
    const feedback = all<{ action: string; song_id: number | null; era_id: number | null }>(
      "SELECT action, song_id, era_id FROM dj_feedback WHERE user_id = ? ORDER BY id DESC LIMIT 200",
      [userId],
    );
    for (const row of feedback) {
      const sign = row.action === "less" || row.action === "avoid" ? -4 : 2.5;
      if (row.song_id) {
        if (sign < 0) skippedIds.add(row.song_id);
        else playedCounts.set(row.song_id, (playedCounts.get(row.song_id) ?? 0) + 1);
      }
      if (row.era_id) eraScores.set(row.era_id, (eraScores.get(row.era_id) ?? 0) + sign);
    }
  }

  const topEraIds = [...eraScores.entries()]
    .filter(([, score]) => score > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([id]) => id);

  return {
    userId,
    sessionKey,
    eraScores,
    tagScores,
    likedIds,
    playedIds,
    skippedIds,
    playedCounts,
    topEraIds,
    totalPlays: plays.length,
    hasSignal: plays.length > 0 || likedIds.size > 0 || eraScores.size > 0,
  };
}

interface Scored {
  track: Track;
  score: number;
}

function scoreTrack(track: Track, taste: Taste, opts: { discovery?: boolean; eraBias?: number; exclude?: Set<number> } = {}): number {
  if (opts.exclude?.has(track.id)) return -1;
  if (track.audioStatus !== "ready") return -1;
  if (taste.skippedIds.has(track.id)) return -1;

  let score = 1;
  score += Math.min(6, Math.log1p(track.playCount) * 1.4);
  score += (taste.eraScores.get(track.eraId) ?? 0) * 1.5;
  score += taste.likedIds.has(track.id) ? 4 : 0;
  for (const tag of track.tags) score += (taste.tagScores.get(tag) ?? 0) * 0.6;
  if (taste.playedCounts.has(track.id)) score += Math.min(3, taste.playedCounts.get(track.id)!);
  if (opts.discovery && !taste.playedIds.has(track.id)) score += 5;
  if (taste.playedIds.has(track.id) && opts.discovery) score -= 3;
  if (opts.eraBias) score += (taste.eraScores.get(opts.eraBias) ?? 0) + 2;
  if (track.quality === "Lossless" || track.quality === "CD Quality") score += 0.4;
  if (track.durationSec && track.durationSec < 45) score -= 1.2;
  score += Math.random() * 1.6;
  return score;
}

export function recommend(taste: Taste, opts: { limit?: number; discovery?: boolean; eraId?: number; exclude?: Set<number>; tag?: string; minDuration?: number; maxDuration?: number } = {}): Track[] {
  const candidates = all<SongRow & { version_count: number }>(
    `SELECT ${SELECT_FIELDS} FROM songs s JOIN eras e ON e.id = s.era_id
      WHERE s.archived = 0 AND s.audio_status = 'ready'
      ${opts.eraId ? "AND s.era_id = ?" : ""}
      ORDER BY s.play_count DESC LIMIT 900`,
    opts.eraId ? [opts.eraId] : [],
  ).map(mapTrack);

  const scored: Scored[] = [];
  for (const track of candidates) {
    if (opts.tag && !track.tags.some((t) => t.toLowerCase() === opts.tag!.toLowerCase())) continue;
    if (opts.minDuration && (track.durationSec ?? 0) < opts.minDuration) continue;
    if (opts.maxDuration && (track.durationSec ?? 0) > opts.maxDuration) continue;
    const score = scoreTrack(track, taste, { discovery: opts.discovery, exclude: opts.exclude, eraBias: opts.eraId });
    if (score > 0) scored.push({ track, score });
  }
  scored.sort((a, b) => b.score - a.score);
  const limit = opts.limit ?? 30;
  // Keep variety: no more than three tracks from one era in a row.
  const out: Track[] = [];
  const eraStreak = new Map<number, number>();
  while (out.length < limit && scored.length) {
    const idx = scored.findIndex((s) => (eraStreak.get(s.track.eraId) ?? 0) < 3);
    const picked = scored.splice(idx === -1 ? 0 : idx, 1)[0];
    if (!picked) break;
    out.push(picked.track);
    eraStreak.set(picked.track.eraId, (eraStreak.get(picked.track.eraId) ?? 0) + 1);
  }
  return out;
}

export function dailyMixes(taste: Taste): { key: string; title: string; subtitle: string; tracks: Track[]; accent: string }[] {
  const eras = all<{ id: number; name: string; slug: string; accent: string }>("SELECT id, name, slug, accent FROM eras WHERE is_hidden = 0");
  const eraById = new Map(eras.map((e) => [e.id, e]));
  let eraList = taste.topEraIds.slice(0, 3);
  if (eraList.length < 3) {
    const popular = all<{ era_id: number; n: number }>(
      "SELECT era_id, COUNT(*) n FROM songs WHERE audio_status = 'ready' AND archived = 0 GROUP BY era_id ORDER BY n DESC LIMIT 6",
    ).map((r) => r.era_id);
    for (const id of popular) {
      if (eraList.length >= 3) break;
      if (!eraList.includes(id)) eraList.push(id);
    }
  }
  return eraList.slice(0, 3).map((eraId, i) => {
    const era = eraById.get(eraId);
    const tracks = recommend(taste, { eraId, limit: 25 });
    return {
      key: `daily-${eraId}`,
      title: `Daily Mix ${i + 1}`,
      subtitle: era ? `${era.name} and nearby eras` : "Your rotation",
      tracks,
      accent: era?.accent ?? "#d9482b",
    };
  });
}

export function madeForYou(taste: Taste): { key: string; title: string; subtitle: string; tracks: Track[]; accent: string }[] {
  const topTag = [...taste.tagScores.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  const mixes: { key: string; title: string; subtitle: string; tracks: Track[]; accent: string }[] = [];
  mixes.push({
    key: "made-you-1",
    title: taste.hasSignal ? "Made For You" : "Where to start",
    subtitle: taste.hasSignal ? "Built from your plays, likes and skips" : "Most played recordings in the vault",
    tracks: recommend(taste, { limit: 20 }),
    accent: "#c8a25a",
  });
  mixes.push({
    key: "made-you-2",
    title: "Deep cuts",
    subtitle: "Lower-played, high-quality recordings",
    tracks: recommend(taste, { limit: 20, discovery: true }),
    accent: "#7f9a86",
  });
  if (topTag) {
    mixes.push({
      key: "made-you-3",
      title: `For the ${topTag.toLowerCase()} fan`,
      subtitle: `You tend to finish tracks tagged ${topTag}`,
      tracks: recommend(taste, { limit: 20, tag: topTag }),
      accent: "#8c6bb1",
    });
  }
  return mixes.filter((m) => m.tracks.length > 0);
}

export interface DJSegment {
  id: string;
  title: string;
  commentary: string;
  tracks: Track[];
}

export interface DJSession {
  key: string;
  title: string;
  intro: string;
  tracks: Track[];
  targetMinutes: number;
  segments: DJSegment[];
}

export function djSession(
  taste: Taste,
  options: { minutes?: number; eraSlug?: string; discovery?: boolean; aggressive?: boolean; chill?: boolean; seedId?: number; exclude?: Set<number> } = {},
): DJSession {
  const minutes = Math.min(Math.max(options.minutes ?? 30, 8), 120);
  const targetSeconds = minutes * 60;
  let eraId: number | undefined;
  let eraName = "";
  if (options.eraSlug) {
    const era = get<{ id: number; name: string }>("SELECT id, name FROM eras WHERE slug = ?", [options.eraSlug]);
    if (era) {
      eraId = era.id;
      eraName = era.name;
    }
  }
  const pool = recommend(taste, {
    limit: 60,
    eraId,
    discovery: options.discovery,
    tag: options.aggressive ? "Alternate Beat" : undefined,
    exclude: options.exclude,
  });
  const filtered = options.chill
    ? pool.filter((t) => (t.durationSec ?? 180) <= 240 && !/snippet/i.test(t.versionKey))
    : options.aggressive
      ? pool
      : pool;

  const selected: Track[] = [];
  let total = 0;
  for (const track of filtered) {
    if (total >= targetSeconds) break;
    selected.push(track);
    total += track.durationSec ?? 150;
  }

  const title = eraName
    ? `${eraName} Session`
    : options.discovery
      ? "Discovery Session"
      : options.aggressive
        ? "Aggressive Carti"
        : options.chill
          ? "Chill Carti"
          : taste.hasSignal
            ? "Your Session"
            : "Vault Intro Session";

  const topEra = taste.topEraIds[0] ? get<{ name: string }>("SELECT name FROM eras WHERE id = ?", [taste.topEraIds[0]])?.name : null;
  const intro = taste.hasSignal
    ? `This set leans on ${topEra ?? "the eras you replay"}, ${selected.length} recordings, about ${minutes} minutes.${
        options.discovery ? " I kept out the songs you already played." : ""
      }`
    : `You have no listening history here yet, so this is the vault's own rotation: ${selected.length} tracks, about ${minutes} minutes.`;

  const segments = buildDjSegments(selected, taste, { discovery: Boolean(options.discovery), eraName, topEra: topEra ?? null });

  return { key: `dj-${Date.now()}`, title, intro, tracks: selected, targetMinutes: minutes, segments };
}

/** Splits a DJ session into Spotify-DJ style blocks with spoken-style commentary. */
function buildDjSegments(
  tracks: Track[],
  taste: Taste,
  context: { discovery: boolean; eraName: string; topEra: string | null },
): DJSegment[] {
  const segments: DJSegment[] = [];
  const blockSize = 3;
  for (let start = 0; start < tracks.length; start += blockSize) {
    const block = tracks.slice(start, start + blockSize);
    const index = segments.length;
    const leadEra = block[0].eraName;
    const eras = [...new Set(block.map((track) => track.eraName))];
    const eraList = eras.length > 1 ? `${eras.slice(0, -1).join(", ")} and ${eras[eras.length - 1]}` : eras[0];
    let commentary: string;
    if (index === 0) {
      commentary = context.eraName
        ? `Let's stay in ${context.eraName}. Starting with "${block[0].title}".`
        : context.discovery
          ? `Here is something new for you. Starting with "${block[0].title}" from ${leadEra}.`
          : context.topEra
            ? `You keep coming back to ${context.topEra}, so let's start there with "${block[0].title}".`
            : `Welcome to the vault. Let's open with "${block[0].title}" from ${leadEra}.`;
    } else if (context.discovery) {
      commentary = `Next, a few you have not heard yet, from ${eraList}. Starting with "${block[0].title}".`;
    } else if (taste.topEraIds.length && block.some((track) => taste.eraScores.get(track.eraId))) {
      commentary = `Staying with the eras you replay. This block touches ${eraList}, starting with "${block[0].title}".`;
    } else {
      commentary = `Keeping the energy up with ${eraList}. Here is "${block[0].title}".`;
    }
    segments.push({
      id: `seg-${index + 1}`,
      title: index === 0 ? "Opening block" : `Block ${index + 1}`,
      commentary,
      tracks: block,
    });
  }
  return segments;
}

export function logFeedback(input: { userId: number | null; sessionKey: string | null; action: string; songId?: number | null; eraId?: number | null }) {
  run("INSERT INTO dj_feedback (user_id, session_key, action, song_id, era_id) VALUES (?, ?, ?, ?, ?)", [
    input.userId,
    input.sessionKey,
    input.action,
    input.songId ?? null,
    input.eraId ?? null,
  ]);
}

export function trending(limit = 12): Track[] {
  const rows = all<SongRow & { version_count: number }>(
    `SELECT ${SELECT_FIELDS} FROM songs s JOIN eras e ON e.id = s.era_id
      WHERE s.archived = 0 AND s.audio_status = 'ready' AND s.play_count > 0
      ORDER BY s.play_count DESC LIMIT ?`,
    [limit],
  );
  return rows.map(mapTrack);
}

export function recentlyAdded(limit = 12): Track[] {
  const rows = all<SongRow & { version_count: number }>(
    `SELECT ${SELECT_FIELDS} FROM songs s JOIN eras e ON e.id = s.era_id
      WHERE s.archived = 0 AND s.audio_status = 'ready' ORDER BY s.created_at DESC, s.id DESC LIMIT ?`,
    [limit],
  );
  return rows.map(mapTrack);
}

export function newFromTrackers(limit = 12): Track[] {
  const rows = all<SongRow & { version_count: number }>(
    `SELECT ${SELECT_FIELDS} FROM songs s JOIN eras e ON e.id = s.era_id
      WHERE s.archived = 0 AND s.audio_status = 'ready' AND s.leak_date IS NOT NULL
      ORDER BY s.leak_date DESC, s.id DESC LIMIT ?`,
    [limit],
  );
  return rows.map(mapTrack);
}

export function discover(taste: Taste, limit = 12): Track[] {
  return recommend(taste, { discovery: true, limit });
}

export function mostPlayed(userId: number | null, sessionKey: string | null, limit = 10): Track[] {
  const key = userId ?? sessionKey;
  if (!key) return trending(limit);
  const rows = all<SongRow & { version_count: number }>(
    `SELECT ${SELECT_FIELDS} FROM songs s JOIN eras e ON e.id = s.era_id
      WHERE s.archived = 0 AND s.id IN (
        SELECT song_id FROM plays WHERE ${userId ? "user_id" : "session_key"} = ? GROUP BY song_id ORDER BY COUNT(*) DESC LIMIT ?
      )
      ORDER BY s.play_count DESC`,
    [key, limit],
  );
  return rows.map(mapTrack);
}
