import { all, get } from "./db";
import { getTrackById } from "./songs";
import type { Track } from "@/lib/types";

interface PlayRow {
  song_id: number;
  played_at: string;
  ms_played: number;
  completed: number;
}

function range(period: "month" | "year", year: number, month?: number) {
  if (period === "month") {
    const start = `${year}-${String(month ?? 1).padStart(2, "0")}-01`;
    const endDate = new Date(year, (month ?? 1), 1);
    const end = endDate.toISOString().slice(0, 10);
    return { start, end };
  }
  return { start: `${year}-01-01`, end: `${year + 1}-01-01` };
}

export function wrapped(userId: number, period: "month" | "year", year: number, month: number) {
  const { start, end } = range(period, year, month);
  const plays = all<PlayRow>(
    "SELECT song_id, played_at, ms_played, completed FROM plays WHERE user_id = ? AND date(played_at) >= ? AND date(played_at) < ?",
    [userId, start, end],
  );

  const totalMs = plays.reduce((sum, p) => sum + p.ms_played, 0);
  const counts = new Map<number, { plays: number; ms: number }>();
  for (const play of plays) {
    const entry = counts.get(play.song_id) ?? { plays: 0, ms: 0 };
    entry.plays += 1;
    entry.ms += play.ms_played;
    counts.set(play.song_id, entry);
  }
  const ranked = [...counts.entries()].sort((a, b) => b[1].plays - a[1].plays);

  const topTracks = ranked.slice(0, period === "year" ? 10 : 5).map(([songId, entry]) => {
    const track = getTrackById(songId);
    return track ? { track, plays: entry.plays, minutes: Math.round(entry.ms / 60000) } : null;
  }).filter(Boolean) as { track: Track; plays: number; minutes: number }[];

  const eraMinutes = new Map<number, { minutes: number; name: string; accent: string; slug: string }>();
  for (const [songId, entry] of counts) {
    const track = getTrackById(songId);
    if (!track) continue;
    const current = eraMinutes.get(track.eraId) ?? { minutes: 0, name: track.eraName, accent: track.accent, slug: track.eraSlug };
    current.minutes += entry.ms / 60000;
    eraMinutes.set(track.eraId, current);
  }
  const topEras = [...eraMinutes.values()].sort((a, b) => b.minutes - a.minutes).slice(0, period === "year" ? 5 : 3);

  const byDay = new Map<string, number>();
  for (const play of plays) {
    const day = play.played_at.slice(0, 10);
    byDay.set(day, (byDay.get(day) ?? 0) + play.ms_played);
  }
  const activeDay = [...byDay.entries()].sort((a, b) => b[1] - a[1])[0] ?? null;

  const months = period === "year" ? Array.from({ length: 12 }, (_, i) => ({ month: i + 1, minutes: 0, plays: 0 })) : [];
  if (period === "year") {
    for (const play of plays) {
      const m = Number(play.played_at.slice(5, 7));
      const entry = months[m - 1];
      if (entry) {
        entry.minutes += play.ms_played / 60000;
        entry.plays += 1;
      }
    }
  }

  const firstPlay = [...plays].sort((a, b) => a.played_at.localeCompare(b.played_at))[0];
  const mostReplayed = ranked[0] ? getTrackById(ranked[0][0]) : null;
  const unique = counts.size;
  const completedCount = plays.filter((p) => p.completed).length;

  // Discovery: songs whose first-ever play by this user falls inside the period.
  const firstPlays = all<{ song_id: number; first: string }>(
    "SELECT song_id, MIN(date(played_at)) AS first FROM plays WHERE user_id = ? GROUP BY song_id",
    [userId],
  ).filter((row) => row.first >= start && row.first < end);

  const allTime = get<{ minutes: number; plays: number }>(
    "SELECT COALESCE(SUM(ms_played), 0) / 60000 AS minutes, COUNT(*) AS plays FROM plays WHERE user_id = ?",
    [userId],
  );

  const personality = describePersonality({
    eraCount: eraMinutes.size,
    completionRate: plays.length ? completedCount / plays.length : 0,
    unique,
    total: plays.length,
    topEra: topEras[0]?.name ?? null,
  });

  const favoriteVersion =
    topTracks
      .map((entry) => entry.track.versionLabel)
      .find((label) => Boolean(label)) ?? null;

  return {
    period,
    year,
    month,
    label: period === "month" ? new Date(year, month - 1, 1).toLocaleString("en-US", { month: "long", year: "numeric" }) : String(year),
    hasData: plays.length > 0,
    totalMinutes: Math.round(totalMs / 60000),
    totalPlays: plays.length,
    uniqueSongs: unique,
    completedRate: plays.length ? Math.round((completedCount / plays.length) * 100) : 0,
    topTracks,
    topEras: topEras.map((era) => ({ ...era, minutes: Math.round(era.minutes) })),
    mostActiveDay: activeDay ? { date: activeDay[0], minutes: Math.round(activeDay[1] / 60000) } : null,
    favoriteVersion,
    discovery: { newSongs: firstPlays.length, percentOfListening: plays.length ? Math.min(100, Math.round((firstPlays.length / Math.max(1, unique)) * 100)) : 0 },
    monthlyTrend: months.map((m) => ({ ...m, minutes: Math.round(m.minutes) })),
    firstSong: firstPlay ? getTrackById(firstPlay.song_id) : null,
    mostReplayed,
    allTimeMinutes: Math.round(allTime?.minutes ?? 0),
    allTimePlays: allTime?.plays ?? 0,
    personality,
  };
}

function describePersonality(input: { eraCount: number; completionRate: number; unique: number; total: number; topEra: string | null }) {
  if (input.total === 0) return "Unwritten";
  if (input.eraCount >= 6) return "Era hopper";
  if (input.completionRate > 0.75) return "Full-play loyalist";
  if (input.unique / Math.max(1, input.total) > 0.7) return "Restless explorer";
  if (input.topEra) return `${input.topEra} devotee`;
  return "Listener";
}

export function listeningOverview(userId: number) {
  const totals = get<{ minutes: number; plays: number; songs: number }>(
    `SELECT COALESCE(SUM(ms_played), 0) / 60000 AS minutes, COUNT(*) AS plays, COUNT(DISTINCT song_id) AS songs FROM plays WHERE user_id = ?`,
    [userId],
  );
  const eras = all<{ name: string; minutes: number; accent: string }>(
    `SELECT e.name, e.accent, SUM(p.ms_played) / 60000 AS minutes
       FROM plays p JOIN songs s ON s.id = p.song_id JOIN eras e ON e.id = s.era_id
      WHERE p.user_id = ? GROUP BY e.id ORDER BY minutes DESC LIMIT 6`,
    [userId],
  );
  const last30 = all<{ day: string; minutes: number }>(
    `SELECT date(played_at) AS day, SUM(ms_played) / 60000 AS minutes
       FROM plays WHERE user_id = ? AND played_at >= datetime('now', '-30 days')
      GROUP BY day ORDER BY day ASC`,
    [userId],
  );
  return {
    totalMinutes: Math.round(totals?.minutes ?? 0),
    totalPlays: totals?.plays ?? 0,
    uniqueSongs: totals?.songs ?? 0,
    topEras: eras.map((e) => ({ name: e.name, accent: e.accent, minutes: Math.round(e.minutes) })),
    daily: last30.map((d) => ({ day: d.day, minutes: Math.round(d.minutes) })),
  };
}
