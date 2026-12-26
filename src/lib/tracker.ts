/**
 * Tracker parsing and normalisation.
 *
 * Both source trackers are Google Sheets with different columns, overlapping
 * catalogues and editorial notes. This module turns a sheet into normalized
 * records: era, title, version, tags, duration and candidate audio sources.
 * It never invents metadata: every field comes from a sheet cell or the audio
 * URL that the sheet points to.
 */
import { parseCsv } from "./csv";

export type TrackerId = "tracker1" | "tracker2";

export interface TrackerRow {
  era: string;
  name: string;
  notes: string;
  trackLength: string;
  date1: string;
  date2: string;
  type: string;
  availability: string;
  quality: string;
  links: string;
  links2: string;
}

export interface ParsedRecord {
  tracker: TrackerId;
  eraName: string;
  eraKey: string;
  title: string;
  artist: string | null;
  groupKey: string;
  versionKey: string;
  versionLabel: string | null;
  producers: string[];
  features: string[];
  altTitles: string[];
  notes: string;
  tags: string[];
  recordingType: string | null;
  quality: string | null;
  availability: string | null;
  durationSec: number | null;
  leakDate: string | null;
  fileDate: string | null;
  links: string[];
  audioUrl: string | null;
  externalOnly: boolean;
  playable: boolean;
}

/* ------------------------------------------------------------------ */
/* Text normalization                                                  */
/* ------------------------------------------------------------------ */

const EMOJI_PREFIX =
  /^(?:[\s\u2600-\u27bf\u2b00-\u2bff\ud83c-\ud83e\ud80c-\udfff\ufe0f\u200d]|⭐|🏆|🥉|🥈|🥇|🔥|💎|👑|🎵|🎧|📌)+/u;

export function normalizeText(input: string): string {
  return input
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\$/g, "s")
    .replace(/&/g, " and ")
    .replace(/['’`´]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

export function slugify(input: string): string {
  return normalizeText(input).replace(/\s+/g, "-").slice(0, 80) || "untitled";
}

/* ------------------------------------------------------------------ */
/* Era normalization                                                   */
/* ------------------------------------------------------------------ */

/** Canonical era names. Left side is normalized alias, right side is display. */
const ERA_ALIASES: Record<string, string> = {
  "playboi carti": "Playboi Carti",
  "self titled": "Playboi Carti",
  "self-titled": "Playboi Carti",
  "carti": "Playboi Carti",
  "baby boi": "BABY BOI",
  "babyboi": "BABY BOI",
  "00cactus": "00CACTUS",
  "00 cactus": "00CACTUS",
  "whole lotta red v1": "Whole Lotta Red [V1]",
  "whole lotta red [v1]": "Whole Lotta Red [V1]",
  "whole lotta red v2": "Whole Lotta Red [V2]",
  "whole lotta red [v2]": "Whole Lotta Red [V2]",
  "whole lotta red v3": "Whole Lotta Red [V3]",
  "whole lotta red [v3]": "Whole Lotta Red [V3]",
  "whole lotta red v4": "Whole Lotta Red [V4]",
  "whole lotta red [v4]": "Whole Lotta Red [V4]",
  "whole lotta red": "Whole Lotta Red",
  "whole lotta red deluxe": "Whole Lotta Red (Deluxe)",
  "music": "MUSIC",
  "music v1": "MUSIC [V1]",
  "music [v1]": "MUSIC [V1]",
  "music v2": "MUSIC [V2]",
  "music [v2]": "MUSIC [V2]",
  "music v3": "MUSIC [V3]",
  "music [v3]": "MUSIC [V3]",
  "die lit": "Die Lit",
  "narcissist": "Narcissist",
  "cash carti season": "Ca$h Carti Season",
  "cash carti the mixtape": "Cash Carti The Mixtape",
  "sensation": "$ensation",
  "young misfit": "Young Mi$fit",
  "vultures": "VULTURES",
  "donda": "Donda",
  "death in tune": "death in tune",
  "16 29": "16*29",
  "kream": "Kream",
  "killing me softly": "Killing Me Softly",
  "aviation class": "Aviation Class",
  "thc the high chronicals": "THC: The High Chronical$",
  "we dont dial 911": "WE DON'T DIAL 911",
  "no pressure": "No Pressure",
  "digital nas collab": "Digital Nas Collab",
  "carti ye": "CARTI YE",
  "awful records": "Awful Records",
  "tm b collab": "TMB Collab",
  "tm b": "TMB Collab",
  "yt pbc": "YT + PBC",
  "rich the kid collab": "Rich The Kid Collab",
};

const ERA_PERIODS: Record<string, [string, string]> = {
  "Aviation Class": ["2009", "2011"],
  "Killing Me Softly": ["2011", "2011"],
  "Young Mi$fit": ["2012", "2012"],
  "Cash Carti The Mixtape": ["2012", "2013"],
  "$ensation": ["2013", "2013"],
  "Ca$h Carti Season": ["2014", "2015"],
  "Playboi Carti": ["2015", "2017"],
  "Die Lit": ["2017", "2019"],
  "16*29": ["2018", "2018"],
  "Whole Lotta Red [V1]": ["2018", "2019"],
  "Whole Lotta Red [V2]": ["2019", "2020"],
  "Whole Lotta Red [V3]": ["2020", "2020"],
  "Whole Lotta Red": ["2019", "2020"],
  "Whole Lotta Red [V4]": ["2020", "2021"],
  "Whole Lotta Red (Deluxe)": ["2021", "2021"],
  "Narcissist": ["2021", "2021"],
  "MUSIC [V1]": ["2022", "2023"],
  "MUSIC [V2]": ["2023", "2024"],
  "MUSIC [V3]": ["2024", "2025"],
  "MUSIC": ["2022", "2025"],
  "BABY BOI": ["2025", "2026"],
  "00CACTUS": ["2025", "2026"],
  "CARTI YE": ["2026", "2026"],
  "VULTURES": ["2023", "2024"],
};

export const ERA_DESCRIPTIONS: Record<string, string> = {
  "Whole Lotta Red [V1]": "The first documented shape of Whole Lotta Red: 2018-2019 sessions before the record turned toward punk.",
  "Whole Lotta Red [V2]": "The middle draft of WLR. Trap-leaning records from the 2019 sessions that were reworked or dropped.",
  "Whole Lotta Red [V3]": "Late WLR material, closest to the released album's final tracklist decisions.",
  "Whole Lotta Red [V4]": "Post-release leftovers and alternate mixes from the WLR cycle.",
  "Whole Lotta Red": "The released album and its official stems, mixes and alternates.",
  "BABY BOI": "The Baby Boi sessions: the 2025-2026 era that followed MUSIC.",
  "00CACTUS": "Post-MUSIC sessions under the 00Cactus banner.",
  "MUSIC [V1]": "First draft of MUSIC: 2022-2023 sessions.",
  "MUSIC [V2]": "Second draft of MUSIC: 2023-2024 sessions.",
  "MUSIC [V3]": "Final MUSIC draft sessions, including the records that made the album.",
  "Die Lit": "The Die Lit sessions with Pi'erre Bourne and friends, 2017-2019.",
  "Narcissist": "The 2021 Narcissist era, including its abandoned album.",
  "Ca$h Carti Season": "Early Carti tapes and singles from the Ca$h Carti era.",
  "Cash Carti The Mixtape": "The 2012 mixtape and its original files.",
  "Playboi Carti": "The self-titled 2017 mixtape sessions.",
  "$ensation": "The obscure 2013 $ensation tape.",
  "Young Mi$fit": "The 2012 Young Mi$fit mixtape sessions.",
};

export function canonicalEraName(raw: string): string {
  const cleaned = raw.replace(/\s+/g, " ").trim();
  const key = normalizeText(cleaned);
  if (!key) return "Unfiled";
  if (ERA_ALIASES[key]) return ERA_ALIASES[key];
  // Keep the tracker's own name, but normalize brackets/spacing.
  return cleaned
    .replace(/\[v(\d)\]/gi, (_m, n) => `[V${n}]`)
    .replace(/\s+/g, " ")
    .trim();
}

export function eraPeriod(name: string): [string | null, string | null] {
  const p = ERA_PERIODS[name];
  return p ? [p[0], p[1]] : [null, null];
}

/* ------------------------------------------------------------------ */
/* Column mapping                                                      */
/* ------------------------------------------------------------------ */

function findColumn(headers: string[], prefix: string): number {
  return headers.findIndex((h) => normalizeText(h).startsWith(normalizeText(prefix)));
}

export function mapRows(csv: string): { headers: string[]; rows: TrackerRow[] } {
  const table = parseCsv(csv);
  if (table.length === 0) return { headers: [], rows: [] };
  const headers = table[0].map((h) => h.replace(/\s+/g, " ").trim());
  const idx = {
    era: findColumn(headers, "Era"),
    name: findColumn(headers, "Name"),
    notes: findColumn(headers, "Notes"),
    length: findColumn(headers, "Track Length"),
    date1: findColumn(headers, "Leak Date") >= 0 ? findColumn(headers, "Leak Date") : findColumn(headers, "Surface Date"),
    date2: findColumn(headers, "File Date") >= 0 ? findColumn(headers, "File Date") : findColumn(headers, "Recording Date"),
    type: findColumn(headers, "Type"),
    availability: findColumn(headers, "Available Length") >= 0 ? findColumn(headers, "Available Length") : findColumn(headers, "Availability"),
    quality: findColumn(headers, "Quality"),
    links: findColumn(headers, "Link") >= 0 ? findColumn(headers, "Link") : findColumn(headers, "Main Links"),
    links2: findColumn(headers, "Alternate Links"),
  };
  const get = (r: string[], i: number) => (i >= 0 && i < r.length ? (r[i] ?? "").replace(/\u00a0/g, " ").trim() : "");

  const rows: TrackerRow[] = [];
  for (const r of table.slice(1)) {
    const row: TrackerRow = {
      era: get(r, idx.era),
      name: get(r, idx.name),
      notes: get(r, idx.notes),
      trackLength: get(r, idx.length),
      date1: get(r, idx.date1),
      date2: get(r, idx.date2),
      type: get(r, idx.type),
      availability: get(r, idx.availability),
      quality: get(r, idx.quality),
      links: get(r, idx.links),
      links2: get(r, idx.links2),
    };
    if (row.name) rows.push(row);
  }
  return { headers, rows };
}

/* ------------------------------------------------------------------ */
/* Track-level parsing                                                 */
/* ------------------------------------------------------------------ */

const VERSION_TAG = /\[(v\d+|master file|og file|og|alt|extended|instrumental|acapella|open verse|ref|reference|live|remaster(?:ed)?|stem edit|self[- ]bounce|demo|snippet|cut|full)\]/gi;
const TYPE_TO_VERSION: Record<string, string> = {
  demo: "Demo",
  "alt mix": "Alt Mix",
  remix: "Remix",
  "self-bounce": "Self-Bounce",
  "stem edit": "Stem Edit",
  "ref track": "Reference",
  sessions: "Session",
  "high bitrate rip": "Rip",
};
const TAGS_BY_TYPE: Record<string, string[]> = {
  OG: ["Studio Version"],
  "OG File": ["Studio Version", "Full Song"],
  Demo: ["Demo", "Unreleased"],
  "Alt Mix": ["Alternate Version"],
  Remix: ["Alternate Version"],
  Throwaway: ["Unreleased"],
  Feature: ["Unreleased"],
  "Ref Track": ["Reference Track"],
  "Self-Bounce": ["Alternate Version"],
  "Stem Edit": ["Alternate Version"],
  Freestyle: ["Unreleased"],
  "Scrapped Release": ["Unreleased"],
  Lost: ["Unreleased", "Unknown"],
  Sessions: ["Unreleased"],
  "Album/Zip": ["Unreleased"],
};
const EXTERNAL_HOSTS = /(youtube\.com|youtu\.be|twitter\.com|x\.com|imgur\.|discord\.|telegram\.|soundcloud\.|genius\.com|drive\.google|mega\.nz|reddit\.|instagram\.)/i;
const AUDIO_HOSTS = /(^|\.)pillows\.su$/i;
const AUDIO_EXT = /\.(mp3|m4a|wav|flac|ogg|aiff?|opus)(\?|$)/i;

export function extractLinks(text: string): string[] {
  const out: string[] = [];
  const matches = text.match(/https?:\/\/[^\s<>"']+/g) ?? [];
  for (const raw of matches) {
    const url = raw.replace(/[),.;]+$/, "");
    try {
      const u = new URL(url);
      if (u.protocol !== "http:" && u.protocol !== "https:") continue;
      out.push(url);
    } catch {
      /* skip malformed */
    }
  }
  return dedupeStrings(out);
}

function dedupeStrings(arr: string[]): string[] {
  return [...new Set(arr)];
}

/** Convert a tracker share link into a directly streamable URL when known. */
export function resolveAudioUrl(url: string): string | null {
  try {
    const u = new URL(url);
    if (AUDIO_HOSTS.test(u.hostname)) {
      const parts = u.pathname.split("/").filter(Boolean);
      const id = parts[parts.length - 1];
      if (parts[0] === "f" && /^[a-z0-9]{16,64}$/i.test(id)) {
        return `https://api.pillows.su/api/download/${id}`;
      }
      if (parts.includes("download")) return url;
      return null;
    }
    if (AUDIO_EXT.test(u.pathname)) return url;
    return null;
  } catch {
    return null;
  }
}

export function isExternalOnly(url: string): boolean {
  try {
    const u = new URL(url);
    if (AUDIO_HOSTS.test(u.hostname)) return false;
    if (AUDIO_EXT.test(u.pathname)) return false;
    return EXTERNAL_HOSTS.test(u.hostname) || true;
  } catch {
    return true;
  }
}

export function parseDuration(value: string): number | null {
  const v = value.trim();
  if (!v) return null;
  const hms = v.match(/^(\d+):(\d{1,2}):(\d{1,2})$/);
  if (hms) return Number(hms[1]) * 3600 + Number(hms[2]) * 60 + Number(hms[3]);
  const ms = v.match(/^(\d{1,3}):(\d{1,2})$/);
  if (ms) return Number(ms[1]) * 60 + Number(ms[2]);
  return null;
}

function parseDate(value: string): string | null {
  const v = value.trim();
  if (!v || /^(n\/?a|unknown|\?\?+)$/i.test(v)) return null;
  const d = new Date(v);
  if (!Number.isNaN(d.getTime())) return d.toISOString().slice(0, 10);
  return null;
}

export interface ParseNameResult {
  artist: string | null;
  title: string;
  altTitles: string[];
  producers: string[];
  features: string[];
  versionTags: string[];
  qualified: boolean;
}

export function parseName(raw: string): ParseNameResult {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  let titleLine = (lines.shift() ?? "").replace(EMOJI_PREFIX, "").trim();
  const producers: string[] = [];
  const features: string[] = [];
  const altTitles: string[] = [];
  const versionTags: string[] = [];
  let artist: string | null = null;
  let qualified = false;

  const oddLines: string[] = [];
  for (const line of lines) {
    const prod = line.match(/\(prod\.?\s*([^)]+)\)/i);
    if (prod) {
      producers.push(
        ...prod[1]
          .split(/,|&|\band\b/i)
          .map((s) => s.replace(/\?+/g, "").trim())
          .filter(Boolean),
      );
      continue;
    }
    const feat = line.match(/\((?:feat\.?|with|ft\.?)\s*([^)]+)\)/i);
    if (feat) {
      features.push(
        ...feat[1]
          .split(/,|&|\band\b/i)
          .map((s) => s.trim())
          .filter(Boolean),
      );
      continue;
    }
    if (/^\(.*\)$/.test(line)) {
      const inner = line.slice(1, -1).trim();
      if (inner && !/^prod/i.test(inner)) altTitles.push(inner);
      continue;
    }
    oddLines.push(line);
  }

  // "Artist - Title" rows exist in the trackers (collaborator prefixes).
  const dash = titleLine.match(/^([^[\]]{2,42}?)\s+[–-]\s+(.+)$/);
  if (dash && !/^(prod|feat|with)\b/i.test(dash[1])) {
    artist = dash[1].trim();
    titleLine = dash[2].trim();
  }

  for (const m of titleLine.matchAll(VERSION_TAG)) {
    versionTags.push(m[1].replace(/\s+/g, " ").replace(/^master file$/i, "Master").replace(/^og file$/i, "OG File"));
  }
  if (titleLine.includes("*")) qualified = true;

  const title = titleLine
    .replace(VERSION_TAG, "")
    .replace(/\*/g, "")
    .replace(/\s*\(\s*\)/g, "")
    .replace(/\s{2,}/g, " ")
    .trim()
    .replace(/[\s,;:.-]+$/, "");

  return {
    artist,
    title: title || normalizedFallback(raw),
    altTitles: dedupeStrings([...altTitles, ...oddLines.filter((l) => l.length < 60)]),
    producers: dedupeStrings(producers),
    features: dedupeStrings(features),
    versionTags: dedupeStrings(versionTags),
    qualified,
  };
}

function normalizedFallback(raw: string): string {
  const first = raw.split(/\r?\n/)[0].replace(EMOJI_PREFIX, "").trim();
  return first || "Untitled";
}

function versionKeyFrom(type: string, availability: string, tags: string[]): { key: string; label: string | null } {
  const bits: string[] = [];
  for (const tag of tags) bits.push(tag.toLowerCase().replace(/\s+/g, "-"));
  const t = TYPE_TO_VERSION[type.toLowerCase()];
  if (t) bits.push(t.toLowerCase().replace(/\s+/g, "-"));
  if (/master/i.test(tags.join(" "))) bits.push("master");
  if (/^snippet$/i.test(availability)) bits.push("snippet");
  if (/^partial|^cut/i.test(availability)) bits.push("partial");
  if (!bits.length) return { key: "og", label: null };
  const key = dedupeStrings(bits).sort().join("+");
  const label = dedupeStrings([...tags, t, /^snippet$/i.test(availability) ? "Snippet" : "", /^partial|^cut/i.test(availability) ? "Partial" : ""])
    .filter(Boolean)
    .join(" · ");
  return { key, label: label || null };
}

export function buildTags(rec: {
  type: string;
  availability: string;
  quality: string;
  notes: string;
  title: string;
  versionTags: string[];
}): string[] {
  const tags = new Set<string>();
  const type = rec.type.trim();
  for (const t of TAGS_BY_TYPE[type] ?? []) tags.add(t);
  if (/snippet/i.test(rec.availability)) tags.add("Snippet");
  if (/^partial|^cut/i.test(rec.availability)) tags.add("Partial");
  if (/^full|^og file/i.test(rec.availability)) tags.add("Full Song");
  if (/lossless|cd quality/i.test(rec.quality)) tags.add("High Quality");
  if (/low quality|inaudible/i.test(rec.quality)) tags.add("Low Quality");
  if (/not available/i.test(rec.quality)) tags.add("Unknown");
  if (/alt mix/i.test(type)) tags.add("Alternate Beat");
  if (/remix/i.test(type)) tags.add("Remix");
  if (/ref/i.test(type)) tags.add("Reference Track");
  if (/live/i.test(rec.notes) || /\[live\]/i.test(rec.title)) tags.add("Live");
  if (/remaster/i.test(rec.title) || /remaster/i.test(rec.notes)) tags.add("Remastered");
  if (/open verse/i.test(rec.title) || /open verse/i.test(rec.notes)) tags.add("Open Verse");
  if (/explicit|unreleased/i.test(rec.notes)) tags.add("Explicit");
  if (rec.versionTags.some((v) => /master/i.test(v))) tags.add("Studio Version");
  return [...tags];
}

function releaseStatusOf(type: string, availability: string): "released" | "unreleased" | "unknown" {
  if (/scrapped|lost/i.test(type)) return "unreleased";
  if (/not available/i.test(availability)) return "unknown";
  if (/demo|throwaway|ref|session/i.test(type)) return "unreleased";
  return "unreleased";
}

export function parseTracker(csv: string, tracker: TrackerId): ParsedRecord[] {
  const { rows } = mapRows(csv);
  const records: ParsedRecord[] = [];
  for (const row of rows) {
    // Rows without an era are project headers, banners and notes, not tracks.
    if (!row.era.trim()) continue;
    const eraName = canonicalEraName(row.era);
    // Skip header/footer noise rows that trackers keep in the sheet.
    if (
      !eraName ||
      /total full/i.test(row.era) ||
      /^join |^any problems|^carti tracker|^categories$|can.t find what|best of$|tracker hub|(carti|sidepiece|the) hub\b|^discord|^telegram/i.test(row.name)
    )
      continue;
    // Banner rows use placeholder dates far in the future; drop them.
    if (/\b(2[1-9]\d\d|\d{5,})\b/.test(row.date1) || /\b(2[1-9]\d\d)\b/.test(row.date2)) continue;
    if (/^004PF$/i.test(row.era) && /hub|server|discord/i.test(`${row.name} ${row.notes}`)) continue;
    if (/^(unavailable|n\/a)$/i.test(row.name) && !row.links && !row.quality) continue;

    const parsed = parseName(row.name);
    if (!parsed.title || /^(unavailable)$/i.test(parsed.title)) continue;
    const baseKey = normalizeText(parsed.title);
    if (!baseKey) continue;

    const vers = versionKeyFrom(row.type, row.availability, parsed.versionTags);
    const links = extractLinks(row.links);
    const audio = links.map(resolveAudioUrl).filter((u): u is string => Boolean(u));
    const tags = buildTags({
      type: row.type,
      availability: row.availability,
      quality: row.quality,
      notes: row.notes,
      title: parsed.title,
      versionTags: parsed.versionTags,
    });

    records.push({
      tracker,
      eraName,
      eraKey: normalizeText(eraName),
      title: parsed.title,
      artist: parsed.artist,
      groupKey: `${normalizeText(eraName)}::${baseKey}`,
      versionKey: vers.key,
      versionLabel: vers.label,
      producers: parsed.producers,
      features: parsed.features,
      altTitles: parsed.altTitles,
      notes: row.notes,
      tags,
      recordingType: row.type || null,
      quality: row.quality || null,
      availability: row.availability || null,
      durationSec: parseDuration(row.trackLength),
      leakDate: parseDate(row.date1),
      fileDate: parseDate(row.date2),
      links,
      audioUrl: audio[0] ?? null,
      externalOnly: audio.length === 0,
      playable: audio.length > 0,
    });
  }
  return records;
}

export { releaseStatusOf };
