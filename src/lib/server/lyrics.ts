import { all, get, json, run } from "./db";

export interface LyricWord {
  t: number;
  e?: number;
  text: string;
}

export interface LyricLine {
  t: number | null;
  /** Optional end time (seconds). Present for lines imported from synced sources. */
  e?: number | null;
  text: string;
  /** Optional word-level timings (from AI sync or enhanced LRC). */
  words?: LyricWord[];
}

export interface LyricsRecord {
  lines: LyricLine[];
  synced: boolean;
  source: string;
  status: string;
}

export interface LyricsMeta {
  title: string;
  artist: string;
  album?: string;
  durationSec?: number | null;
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
  const lines = json<LyricLine[]>(row.lines, []);
  return {
    lines,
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

const TIME_TAG = /^\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/;
const WORD_TAG = /<(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?>/g;

function tagSeconds(min: string, sec: string, frac?: string): number {
  const f = frac ? Number(`0.${frac}`) : 0;
  return Math.round((Number(min) * 60 + Number(sec) + f) * 1000) / 1000;
}

function parseEnhancedWords(text: string, lineStart: number, nextLineStart: number | null): { text: string; words: LyricWord[] } {
  const matches = [...text.matchAll(WORD_TAG)];
  if (!matches.length) return { text: text.trim(), words: [] };
  const words: LyricWord[] = [];
  for (let i = 0; i < matches.length; i++) {
    const m = matches[i];
    const start = tagSeconds(m[1], m[2], m[3]);
    const from = (m.index ?? 0) + m[0].length;
    const to = i + 1 < matches.length ? matches[i + 1].index ?? text.length : text.length;
    const word = text.slice(from, to).trim();
    if (!word) continue;
    words.push({ t: start, text: word });
  }
  for (let i = 0; i < words.length; i++) {
    const next = i + 1 < words.length ? words[i + 1].t : nextLineStart ?? words[i].t + Math.max(0.35, words[i].text.length * 0.09);
    words[i].e = Math.max(words[i].t + 0.05, Math.min(next, words[i].t + 2.5));
  }
  return { text: words.map((w) => w.text).join(" "), words };
}

/* -------------------------------- TTML ---------------------------------- */

function parseTtmlTime(value: string | undefined): number | null {
  if (!value) return null;
  const raw = value.trim().toLowerCase();
  if (!raw) return null;
  const unit = raw.match(/^([\d.]+)(ms|s|m|h)$/);
  if (unit) {
    const n = Number(unit[1]);
    if (!Number.isFinite(n)) return null;
    return unit[2] === "ms" ? n / 1000 : unit[2] === "m" ? n * 60 : unit[2] === "h" ? n * 3600 : n;
  }
  const parts = raw.split(":");
  if (parts.some((part) => part === "" || !Number.isFinite(Number(part)))) return null;
  const nums = parts.map(Number);
  if (nums.length === 3) return nums[0] * 3600 + nums[1] * 60 + nums[2];
  if (nums.length === 2) return nums[0] * 60 + nums[1];
  if (nums.length === 1) return nums[0];
  return null;
}

function xmlDecode(value: string): string {
  return value
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec: string) => String.fromCodePoint(Number(dec)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

function attr(attrs: string, name: string): string | undefined {
  const match = attrs.match(new RegExp(`(?:^|\\s)${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, "i"));
  return match ? xmlDecode(match[2] ?? match[3] ?? "") : undefined;
}

function stripTags(value: string): string {
  return xmlDecode(value.replace(/<br\s*\/?>/gi, " ").replace(/<[^>]+>/g, " "))
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Parses Apple Music TTML (word-by-word or line timing). Spans inside a <p>
 * become word timings, so imported TTML keeps its word-by-word timing.
 */
export function parseTtml(text: string): { lines: LyricLine[]; synced: boolean; wordTimed: boolean } {
  const clean = text.replace(/^\uFEFF/, "");
  const paragraphs = [...clean.matchAll(/<p\b([^>]*)>([\s\S]*?)<\/p>/gi)];
  const lines: LyricLine[] = [];
  let wordTimed = false;
  let sawTiming = false;

  for (const match of paragraphs) {
    const attrs = match[1] ?? "";
    const inner = match[2] ?? "";
    const begin = parseTtmlTime(attr(attrs, "begin"));
    const end = parseTtmlTime(attr(attrs, "end"));
    if (begin != null || end != null) sawTiming = true;
    const spans = [...inner.matchAll(/<span\b([^>]*)>([\s\S]*?)<\/span>/gi)];
    const words: LyricWord[] = [];
    if (spans.length) {
      for (const span of spans) {
        const t = parseTtmlTime(attr(span[1] ?? "", "begin"));
        const e = parseTtmlTime(attr(span[1] ?? "", "end"));
        const word = stripTags(span[2] ?? "");
        if (!word) continue;
        if (t == null && e == null) continue;
        words.push({ t: t ?? e ?? 0, e: e ?? undefined, text: word });
      }
    }
    const plain = stripTags(inner);
    if (!plain && !words.length) continue;
    if (words.length) {
      wordTimed = true;
      let prev = begin ?? words[0].t;
      for (let i = 0; i < words.length; i++) {
        const next = i + 1 < words.length ? Math.max(words[i + 1].t, words[i].t + 0.01) : undefined;
        if (words[i].e == null) words[i].e = next ?? end ?? Math.max(words[i].t + 0.3, words[i].t + words[i].text.length * 0.09);
        if (!Number.isFinite(words[i].t)) words[i].t = prev;
        prev = words[i].t;
      }
    }
    const lineStart = begin ?? (words.length ? words[0].t : null);
    if (lineStart == null && !plain) continue;
    lines.push({
      t: lineStart,
      e: end ?? (words.length ? words[words.length - 1].e ?? null : null),
      text: plain || words.map((w) => w.text).join(" "),
      ...(words.length ? { words } : {}),
    });
  }

  if (!lines.length) {
    // TTML without <p> tags: treat the text as plain lyrics.
    const plain = stripTags(clean.replace(/<head>[\s\S]*?<\/head>/gi, ""));
    return { lines: plain.split(/\n+/).map((line) => ({ t: null, text: line.trim() })).filter((line) => line.text), synced: false, wordTimed: false };
  }
  lines.sort((a, b) => (a.t ?? Infinity) - (b.t ?? Infinity));
  return { lines, synced: sawTiming || lines.some((line) => line.t != null), wordTimed };
}

/**
 * Parses TTML, LRC (plain or enhanced word timing), `.lrc` without timestamps
 * and pasted plain text. Multiple time tags on one line expand to repetitions.
 */
export function parseLyricsText(text: string): { lines: LyricLine[]; synced: boolean; wordTimed: boolean } {
  const clean = text.replace(/^\uFEFF/, "");
  if (/<tt[\s>]/i.test(clean) || /<\?xml[\s\S]*<tt\b/i.test(clean)) {
    const ttml = parseTtml(clean);
    if (ttml.lines.length) return ttml;
  }
  const raw = clean.split(/\r?\n/);
  const timed: { t: number; body: string }[] = [];
  const untimed: string[] = [];
  let sawTimed = false;

  for (const line of raw) {
    const trimmed = line.trim();
    if (!trimmed) {
      if (timed.length || sawTimed) untimed.push("");
      continue;
    }
    if (TIME_TAG.test(trimmed)) {
      let rest = trimmed;
      const stamps: number[] = [];
      let match: RegExpExecArray | null;
      while ((match = TIME_TAG.exec(rest))) {
        stamps.push(tagSeconds(match[1], match[2], match[3]));
        rest = rest.slice(match[0].length).trimStart();
      }
      sawTimed = true;
      for (const t of stamps) timed.push({ t, body: rest });
    } else if (/^\[(ti|ar|al|by|offset|re|ve|length|au|la):/i.test(trimmed)) {
      continue;
    } else {
      untimed.push(trimmed);
    }
  }

  if (!sawTimed) {
    return { lines: untimed.map((line) => ({ t: null, text: line })), synced: false, wordTimed: false };
  }

  timed.sort((a, b) => a.t - b.t);
  let wordTimed = false;
  const lines: LyricLine[] = timed.map((entry, i) => {
    const next = i + 1 < timed.length ? timed[i + 1].t : null;
    if (WORD_TAG.test(entry.body)) {
      WORD_TAG.lastIndex = 0;
      wordTimed = true;
      const parsed = parseEnhancedWords(entry.body, entry.t, next);
      return {
        t: entry.t,
        e: next != null ? Math.max(entry.t + 0.2, Math.min(next - 0.02, entry.t + 12)) : null,
        text: parsed.text,
        words: parsed.words,
      };
    }
    WORD_TAG.lastIndex = 0;
    return {
      t: entry.t,
      e: next != null ? Math.max(entry.t + 0.2, Math.min(next - 0.02, entry.t + 12)) : null,
      text: entry.body,
    };
  });
  return { lines, synced: true, wordTimed };
}

/* ------------------------------ export formats --------------------------- */

function lrcTime(seconds: number): string {
  const safe = Math.max(0, seconds);
  const total = Math.round(safe * 100);
  const m = Math.floor(total / 6000);
  const cs = total % 6000;
  return `${String(m).padStart(2, "0")}:${String(Math.floor(cs / 100)).padStart(2, "0")}.${String(cs % 100).padStart(2, "0")}`;
}

function ttmlTime(seconds: number): string {
  const safe = Math.max(0, seconds);
  const ms = Math.round(safe * 1000);
  const m = Math.floor(ms / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  const rest = ms % 1000;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(rest).padStart(3, "0")}`;
}

function xmlEscape(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export function linesToLrc(lines: LyricLine[], meta: LyricsMeta): string {
  const out: string[] = [];
  if (meta.title) out.push(`[ti:${meta.title}]`);
  if (meta.artist) out.push(`[ar:${meta.artist}]`);
  if (meta.album) out.push(`[al:${meta.album}]`);
  if (meta.durationSec) {
    const total = Math.round(meta.durationSec);
    out.push(`[length:${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}]`);
  }
  out.push("[by:CartiFM]");
  for (const line of lines) {
    if (!line.text?.trim()) continue;
    if (line.t == null) {
      out.push(line.text.trim());
      continue;
    }
    if (line.words?.length) {
      const parts = line.words.map((w) => `<${lrcTime(w.t)}>${w.text}`).join(" ");
      const end = line.e ?? line.words[line.words.length - 1].e;
      out.push(`[${lrcTime(line.t)}] ${parts}${end ? ` <${lrcTime(end)}>` : ""}`);
      continue;
    }
    out.push(`[${lrcTime(line.t)}] ${line.text.trim()}`);
  }
  return out.join("\n") + "\n";
}

/** TTML for Apple Music / Spicy Lyrics. Uses word timing when available, line timing otherwise. */
export function linesToTtml(lines: LyricLine[], meta: LyricsMeta): string {
  const timed = lines.filter((line) => line.text?.trim() && line.t != null);
  const hasWords = timed.some((line) => line.words?.length);
  const timing = hasWords ? "Word" : "Line";
  const endOf = (line: LyricLine, index: number): number => {
    if (line.e != null) return line.e;
    const next = timed[index + 1]?.t;
    if (next != null) return Math.max((line.t ?? 0) + 0.5, next - 0.05);
    return (line.t ?? 0) + 5;
  };
  let duration = meta.durationSec ?? 0;
  for (let i = 0; i < timed.length; i++) duration = Math.max(duration, endOf(timed[i], i));

  const out: string[] = [];
  out.push('<?xml version="1.0" encoding="UTF-8"?>');
  out.push(
    '<tt xmlns="http://www.w3.org/ns/ttml" xmlns:itunes="http://music.apple.com/lyric-ttml-internal" xmlns:ttm="http://www.w3.org/ns/ttml#metadata" itunes:timing="' +
      timing +
      '" xml:lang="en">',
  );
  out.push("  <head>");
  out.push("    <metadata>");
  if (meta.title) out.push(`      <ttm:title>${xmlEscape(meta.title)}</ttm:title>`);
  out.push('      <ttm:agent type="person" xml:id="v1">');
  out.push(`        <ttm:name type="full">${xmlEscape(meta.artist || "Playboi Carti")}</ttm:name>`);
  out.push("      </ttm:agent>");
  out.push('      <iTunesMetadata xmlns="http://music.apple.com/lyric-ttml-internal" leadingSilence="0">');
  out.push("        <translations/>");
  out.push("      </iTunesMetadata>");
  out.push("    </metadata>");
  out.push("  </head>");
  out.push(`  <body dur="${ttmlTime(duration)}">`);
  if (timed.length) {
    out.push(`    <div begin="${ttmlTime(timed[0].t ?? 0)}" end="${ttmlTime(endOf(timed[timed.length - 1], timed.length - 1))}">`);
    timed.forEach((line, index) => {
      const start = line.t ?? 0;
      const end = Math.max(endOf(line, index), start + 0.001);
      const open = `      <p begin="${ttmlTime(start)}" end="${ttmlTime(end)}" itunes:key="L${index + 1}" ttm:agent="v1">`;
      if (!line.words?.length) {
        out.push(`${open}${xmlEscape(line.text.trim())}</p>`);
        return;
      }
      const spans = line.words.map((word, wi) => {
        const ws = Math.max(start, Math.min(end - 0.001, word.t));
        const nextWord = line.words![wi + 1]?.t;
        const we = Math.max(ws + 0.001, Math.min(end, word.e ?? nextWord ?? end));
        return `<span begin="${ttmlTime(ws)}" end="${ttmlTime(we)}">${xmlEscape(word.text)}</span>`;
      });
      out.push(`${open}${spans.join(" ")}</p>`);
    });
    out.push("    </div>");
  }
  out.push("  </body>");
  out.push("</tt>");
  return out.join("\n") + "\n";
}

export function linesToPlain(lines: LyricLine[]): string {
  return lines.map((line) => line.text ?? "").join("\n") + "\n";
}

export type LyricsFormat = "lrc" | "ttml";

export function exportLyrics(songId: number, format: LyricsFormat) {
  const record = getLyricsFor(songId);
  if (!record || !record.lines.length) return null;
  const row = get<{ title: string; artist: string; era_name: string; duration_sec: number | null }>(
    "SELECT s.title, s.artist, s.duration_sec, e.name AS era_name FROM songs s JOIN eras e ON e.id = s.era_id WHERE s.id = ?",
    [songId],
  );
  if (!row) return null;
  const meta: LyricsMeta = { title: row.title, artist: row.artist || "Playboi Carti", album: row.era_name, durationSec: row.duration_sec };
  if (format === "ttml") {
    return { filename: `${row.title}.ttml`, mime: "application/ttml+xml; charset=utf-8", content: linesToTtml(record.lines, meta), wordTimed: record.lines.some((l) => l.words?.length) };
  }
  return { filename: `${row.title}.lrc`, mime: "text/plain; charset=utf-8", content: linesToLrc(record.lines, meta), wordTimed: record.lines.some((l) => l.words?.length) };
}

/* ------------------------------ submissions ------------------------------ */

export function submitLyrics(songId: number, userId: number | null, lines: LyricLine[], note: string, source = "Community") {
  run("INSERT INTO lyric_submissions (song_id, user_id, lines, note, source) VALUES (?, ?, ?, ?, ?)", [
    songId,
    userId,
    JSON.stringify(lines),
    note.slice(0, 300),
    source.slice(0, 60) || "Community",
  ]);
}

export function pendingSubmissions() {
  return all(
    `SELECT l.*, s.title, u.username FROM lyric_submissions l
       LEFT JOIN songs s ON s.id = l.song_id LEFT JOIN users u ON u.id = l.user_id
      WHERE l.status = 'pending' ORDER BY l.id DESC LIMIT 100`,
  );
}
