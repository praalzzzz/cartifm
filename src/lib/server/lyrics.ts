import { all, get, json, run } from "./db";

export interface LyricLine {
  t: number | null;
  text: string;
}

export interface LyricsRecord {
  lines: LyricLine[];
  synced: boolean;
  source: string;
  status: string;
}

/**
 * Lyrics come only from rows an admin or moderator published. Nothing is
 * generated: an empty result is the correct answer for a song without lyrics.
 */
export function getLyricsFor(songId: number): LyricsRecord | null {
  const row = get<{ lines: string; synced: number; source: string; status: string }>(
    "SELECT lines, synced, source, status FROM lyrics WHERE song_id = ? AND status = 'published'",
    [songId],
  );
  if (!row) return null;
  return {
    lines: json<LyricLine[]>(row.lines, []),
    synced: Number(row.synced) === 1,
    source: row.source,
    status: row.status,
  };
}

export function getAllLyricsForAdmin(songId: number) {
  return get("SELECT * FROM lyrics WHERE song_id = ?", [songId]);
}

export function upsertLyrics(input: {
  songId: number;
  lines: LyricLine[];
  synced: boolean;
  source: string;
  status?: string;
  updatedBy: number | null;
}) {
  run(
    `INSERT INTO lyrics (song_id, lines, synced, source, status, updated_by, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, datetime('now'))
     ON CONFLICT(song_id) DO UPDATE SET
       lines = excluded.lines, synced = excluded.synced, source = excluded.source,
       status = excluded.status, updated_by = excluded.updated_by, updated_at = datetime('now')`,
    [input.songId, JSON.stringify(input.lines), input.synced ? 1 : 0, input.source, input.status ?? "published", input.updatedBy],
  );
}

export function parseLyricsText(text: string): { lines: LyricLine[]; synced: boolean } {
  const raw = text.split(/\r?\n/);
  let synced = false;
  const lines: LyricLine[] = [];
  for (const line of raw) {
    const match = line.match(/^\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]\s*(.*)$/);
    if (match) {
      synced = true;
      const seconds = Number(match[1]) * 60 + Number(match[2]) + (match[3] ? Number(`0.${match[3]}`) : 0);
      lines.push({ t: Math.round(seconds * 100) / 100, text: match[4].trim() });
    } else {
      lines.push({ t: null, text: line.trim() });
    }
  }
  return { lines, synced };
}

export function submitLyrics(songId: number, userId: number | null, lines: LyricLine[], note: string) {
  run("INSERT INTO lyric_submissions (song_id, user_id, lines, note) VALUES (?, ?, ?, ?)", [
    songId,
    userId,
    JSON.stringify(lines),
    note,
  ]);
}

export function pendingSubmissions() {
  return all(
    `SELECT l.*, s.title, u.username FROM lyric_submissions l
       LEFT JOIN songs s ON s.id = l.song_id LEFT JOIN users u ON u.id = l.user_id
      WHERE l.status = 'pending' ORDER BY l.id DESC LIMIT 100`,
  );
}
