import { handler, ok } from "@/lib/server/http";
import { getSessionUser } from "@/lib/server/auth";
import { all, get } from "@/lib/server/db";
import { listEras, recentlyPlayed } from "@/lib/server/songs";
import {
  buildTaste,
  dailyMixes,
  discover,
  madeForYou,
  mostPlayed,
  newFromTrackers,
  recentlyAdded,
  recommend,
  trending,
} from "@/lib/server/recommend";
import type { Announcement, HomeData } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET() {
  return handler(async () => {
    const user = await getSessionUser();
    const taste = buildTaste(user?.id ?? null, null);
    const userId = user?.id ?? null;

    const favoriteEras = listEras()
      .filter((era) => taste.topEraIds.includes(era.id))
      .slice(0, 6);
    const fallbackEras = listEras()
      .sort((a, b) => b.playableCount - a.playableCount)
      .slice(0, 6);

    const lastPlay = userId
      ? get<{ song_id: number; ms_played: number }>(
          "SELECT song_id, ms_played FROM plays WHERE user_id = ? ORDER BY played_at DESC LIMIT 1",
          [userId],
        )
      : null;

    const weekStats = userId
      ? get<{ minutes: number; plays: number }>(
          `SELECT COALESCE(SUM(ms_played), 0) / 60000 AS minutes, COUNT(*) AS plays FROM plays
            WHERE user_id = ? AND played_at >= datetime('now', '-7 days')`,
          [userId],
        )
      : null;

    const streak = userId ? computeStreak(userId) : 0;

    const announcements = all<{
      id: number;
      title: string;
      body: string;
      cover_path: string | null;
      category: string;
      priority: string;
      pinned: number;
      status: string;
      publish_at: string;
      expires_at: string | null;
      created_at: string;
      author_name: string | null;
      author_role: string | null;
    }>(
      `SELECT a.*, u.username AS author_name, u.role AS author_role FROM announcements a LEFT JOIN users u ON u.id = a.author_id
        WHERE a.status = 'published' AND a.publish_at <= datetime('now') AND (a.expires_at IS NULL OR a.expires_at > datetime('now'))
        ORDER BY a.pinned DESC, a.publish_at DESC LIMIT 4`,
    );

    const data: HomeData = {
      continueListening: null,
      recentlyPlayed: recentlyPlayed(userId, null, 10),
      favoriteEras: favoriteEras.length ? favoriteEras : fallbackEras,
      dailyMixes: dailyMixes(taste),
      madeForYou: madeForYou(taste),
      discover: discover(taste, 12),
      trending: trending(12),
      recentlyAdded: recentlyAdded(12),
      newFromTrackers: newFromTrackers(12),
      djPicks: recommend(taste, { limit: 10 }),
      announcements: announcements.map<Announcement>((row) => ({
        id: row.id,
        title: row.title,
        body: row.body,
        coverPath: row.cover_path,
        category: row.category,
        priority: row.priority,
        pinned: Boolean(row.pinned),
        status: row.status,
        publishAt: row.publish_at,
        expiresAt: row.expires_at,
        createdAt: row.created_at,
        authorName: row.author_name,
        authorRole: (row.author_role as Announcement["authorRole"]) ?? null,
      })),
      mostPlayed: mostPlayed(userId, null, 10),
      stats: {
        minutesThisWeek: Math.round(weekStats?.minutes ?? 0),
        playsThisWeek: weekStats?.plays ?? 0,
        streakDays: streak,
      },
    };

    if (lastPlay) {
      const { getTrackById } = await import("@/lib/server/songs");
      const track = getTrackById(lastPlay.song_id);
      if (track) data.continueListening = { track, positionMs: lastPlay.ms_played };
    }

    return ok(data);
  });
}

function computeStreak(userId: number): number {
  const days = all<{ day: string }>(
    "SELECT DISTINCT date(played_at) AS day FROM plays WHERE user_id = ? ORDER BY day DESC LIMIT 60",
    [userId],
  ).map((r) => r.day);
  if (!days.length) return 0;
  let streak = 0;
  const today = new Date();
  for (let i = 0; i < days.length; i++) {
    const expected = new Date(today);
    expected.setDate(today.getDate() - i);
    if (days[i] === expected.toISOString().slice(0, 10)) streak++;
    else if (i === 0 && days[0] === new Date(today.getTime() - 86400_000).toISOString().slice(0, 10)) {
      // allow the streak to start yesterday
      continue;
    } else break;
  }
  return streak;
}
