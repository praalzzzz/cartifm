import { all, run, tx } from "./db";

/**
 * One canonical recording per group_key. Every query shows only the canonical
 * row unless "all versions" is on. A song that exists as a lone demo stays,
 * because it is the only row in its group.
 */

const QUALITY: Record<string, number> = {
  lossless: 30,
  "cd quality": 26,
  "high quality": 20,
  recording: 12,
  performance: 10,
  "low quality": 0,
  inaudible: -25,
  "not available": -35,
};

const AVAILABILITY: Record<string, number> = {
  "og file": 28,
  full: 24,
  confirmed: 16,
  "self-bounce": 8,
  cut: 2,
  "beat only": -4,
  tagged: -6,
  questionable: -14,
  "conflicting sources": -12,
  rumored: -18,
  partial: -22,
  snippet: -30,
};

const TYPE: Record<string, number> = {
  og: 14,
  "og file": 10,
  "album track": 12,
  "scrapped release": 4,
  demo: -6,
  throwaway: -8,
  "alt mix": -8,
  remix: -14,
  "ref track": -12,
  "stem edit": -12,
  "high bitrate rip": 6,
  snippet: -24,
  partial: -24,
  lost: -30,
};

const AUDIO: Record<string, number> = { ready: 45, external_only: 20, broken: -10, unavailable: 0, unknown: 0 };

export interface ScorableSong {
  id: number;
  audio_status: string;
  quality: string | null;
  availability: string | null;
  recording_type: string | null;
  duration_sec: number | null;
  play_count: number;
  source_count: number;
}

export function canonicalScore(song: ScorableSong): number {
  const quality = QUALITY[(song.quality ?? "").toLowerCase()] ?? 0;
  const availability = AVAILABILITY[(song.availability ?? "").toLowerCase()] ?? 0;
  const type = TYPE[(song.recording_type ?? "").toLowerCase()] ?? 0;
  const audio = AUDIO[song.audio_status] ?? 0;
  const duration = Math.min((song.duration_sec ?? 0) / 20, 15);
  const sources = Math.min(song.source_count, 4) * 6;
  const plays = Math.min(song.play_count, 5);
  return audio + quality + availability + type + duration + sources + plays;
}

export function pickCanonical<T extends ScorableSong>(songs: T[]): T | null {
  let best: { score: number; song: T } | null = null;
  for (const song of songs) {
    const score = canonicalScore(song);
    if (!best || score > best.score || (score === best.score && song.id < best.song.id)) best = { score, song };
  }
  return best?.song ?? null;
}

/** Recompute the canonical flag. Pass group keys to limit the work. */
export function recomputeCanonical(groupKeys?: string[]): number {
  const where = groupKeys?.length ? `AND s.group_key IN (${groupKeys.map(() => "?").join(",")})` : "";
  const rows = all<ScorableSong & { group_key: string }>(
    `SELECT s.id, s.group_key, s.audio_status, s.quality, s.availability, s.recording_type, s.duration_sec, s.play_count,
            (SELECT COUNT(*) FROM song_sources src WHERE src.song_id = s.id) AS source_count
       FROM songs s WHERE s.archived = 0 ${where}`,
    groupKeys ?? [],
  );
  const groups = new Map<string, (ScorableSong & { group_key: string })[]>();
  for (const row of rows) {
    const list = groups.get(row.group_key) ?? [];
    list.push(row);
    groups.set(row.group_key, list);
  }
  let changed = 0;
  tx(() => {
    for (const list of groups.values()) {
      const best = pickCanonical(list);
      for (const song of list) {
        const want = song.id === best?.id ? 1 : 0;
        const info = run("UPDATE songs SET is_canonical = ? WHERE id = ? AND is_canonical IS NOT ?", [want, song.id, want]);
        changed += Number(info.changes ?? 0);
      }
    }
  });
  return changed;
}
