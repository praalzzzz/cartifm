import fs from "node:fs";
import path from "node:path";
import { loadEnv } from "../src/lib/server/env";

loadEnv();
const { all, run } = await import("../src/lib/server/db");

/**
 * Finds era artwork online (iTunes first, Deezer second), saves it under
 * public/media/covers and writes the path to eras.cover_path.
 * Eras with no usable match keep their typographic fallback.
 */

interface Era {
  id: number;
  slug: string;
  name: string;
  cover_path: string | null;
}

const OUT_DIR = path.join(process.cwd(), "public", "media", "covers");

// Search hints for names that do not read well as a search term.
const ALIASES: Record<string, string[]> = {
  "16-29": ["16*29", "16 29 playboi carti"],
  "whole-lotta-red-v1": ["whole lotta red"],
  "whole-lotta-red-v2": ["whole lotta red"],
  "whole-lotta-red-v3": ["whole lotta red"],
  "whole-lotta-red-v4": ["whole lotta red"],
  "whole-lotta-red-deluxe": ["whole lotta red"],
  "music-v1": ["music playboi carti"],
  "music-v2": ["music playboi carti"],
  "music-v3": ["music playboi carti"],
  "playboi-carti": ["playboi carti"],
  "die-lit": ["die lit"],
  "cash-carti-the-mixtape": ["playboi carti"],
  "cash-carti-season": ["playboi carti"],
  "young-misfit": ["playboi carti"],
  sensation: ["playboi carti"],
  narcissist: ["playboi carti"],
  "baby-boi": ["playboi carti"],
  "carti-ye": ["playboi carti"],
  vultures: ["vultures"],
  donda: ["donda"],
  kream: ["playboi carti"],
  "awful-records": ["awful records"],
  "rich-the-kid-collab": ["rich the kid"],
  "tmb-collab": ["playboi carti"],
  "yt-pbc": ["playboi carti"],
  "thc-the-high-chronicals": ["playboi carti"],
  "004pf": ["playboi carti"],
  "004kt": ["playboi carti"],
  "death-in-tune": ["playboi carti"],
};

function norm(value: string): string {
  return value
    .toLowerCase()
    .replace(/\[[^\]]*\]/g, " ")
    .replace(/\([^)]*\)/g, " ")
    .replace(/[^a-z0-9* ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function termsFor(era: Era): string[] {
  const base = norm(era.name);
  const list = new Set<string>();
  for (const alias of ALIASES[era.slug] ?? []) list.add(alias);
  if (base) list.add(base);
  if (base && !base.includes("playboi carti")) list.add(`${base} playboi carti`);
  list.add("playboi carti");
  return [...list];
}

function similarity(a: string, b: string): number {
  const A = new Set(norm(a).split(" ").filter(Boolean));
  const B = new Set(norm(b).split(" ").filter(Boolean));
  if (!A.size || !B.size) return 0;
  let shared = 0;
  for (const word of A) if (B.has(word)) shared++;
  return shared / Math.max(A.size, B.size);
}

interface Candidate {
  title: string;
  artist: string;
  art: string;
  source: string;
}

async function itunes(term: string): Promise<Candidate[]> {
  const url = `https://itunes.apple.com/search?term=${encodeURIComponent(term)}&entity=album&limit=25&country=US`;
  const res = await fetch(url, { signal: AbortSignal.timeout(15_000) });
  if (!res.ok) return [];
  const data = (await res.json()) as { results?: { collectionName?: string; artistName?: string; artworkUrl100?: string }[] };
  return (data.results ?? [])
    .filter((r) => r.collectionName && r.artworkUrl100)
    .map((r) => ({
      title: r.collectionName!,
      artist: r.artistName ?? "",
      art: r.artworkUrl100!.replace(/\/\d+x\d+bb\./, "/600x600bb."),
      source: "itunes",
    }));
}

async function deezer(term: string): Promise<Candidate[]> {
  const url = `https://api.deezer.com/search/album?q=${encodeURIComponent(term)}&limit=25`;
  const res = await fetch(url, { signal: AbortSignal.timeout(15_000) });
  if (!res.ok) return [];
  const data = (await res.json()) as { data?: { title?: string; artist?: { name?: string }; cover_xl?: string }[] };
  return (data.data ?? [])
    .filter((r) => r.title && r.cover_xl)
    .map((r) => ({ title: r.title!, artist: r.artist?.name ?? "", art: r.cover_xl!, source: "deezer" }));
}

const ARTISTS: Record<string, string[]> = {
  donda: ["kanye", "ye"],
  vultures: ["kanye", "vultures", "ty dolla"],
  "rich-the-kid-collab": ["rich the kid"],
  "awful-records": ["awful"],
};

function pick(candidates: Candidate[], era: Era, exactOnly: boolean): Candidate | null {
  const allowed = ARTISTS[era.slug] ?? ["carti"];
  let best: { score: number; item: Candidate } | null = null;
  for (const item of candidates) {
    const artist = norm(item.artist);
    // Only take artwork from the right artist, so a same-name album by
    // someone else never ends up on an era page.
    if (!allowed.some((name) => artist.includes(name))) continue;
    const sim = similarity(item.title, era.name);
    if (exactOnly && sim < 1) continue;
    if (sim < 0.7) continue;
    const score = sim * 100 + 45;
    if (!best || score > best.score) best = { score, item };
  }
  return best?.item ?? null;
}

async function download(url: string, file: string): Promise<boolean> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(25_000) });
    if (!res.ok) return false;
    const type = res.headers.get("content-type") ?? "";
    if (!type.startsWith("image/")) return false;
    const bytes = Buffer.from(await res.arrayBuffer());
    if (bytes.length < 2000) return false;
    fs.writeFileSync(file, bytes);
    return true;
  } catch {
    return false;
  }
}

fs.mkdirSync(OUT_DIR, { recursive: true });

const eras = all<Era>("SELECT id, slug, name, cover_path FROM eras ORDER BY sort_order, name");
const results: { slug: string; matched: string | null; source?: string }[] = [];

for (const era of eras) {
  let chosen: Candidate | null = null;
  const terms = termsFor(era);

  // Prefer an album whose name matches the era name, then fall back to the artist.
  for (const term of terms) {
    const found = [...(await itunes(term)), ...(await deezer(term))];
    chosen = pick(found, era, true) ?? pick(found, era, false);
    if (chosen) break;
  }
  if (!chosen && era.slug !== "playboi-carti") {
    const found = await itunes("playboi carti");
    chosen = pick(found, era, true);
  }

  if (!chosen) {
    results.push({ slug: era.slug, matched: null });
    continue;
  }

  const file = path.join(OUT_DIR, `${era.slug}.jpg`);
  const ok = await download(chosen.art, file);
  if (!ok) {
    results.push({ slug: era.slug, matched: null });
    continue;
  }
  const webPath = `/media/covers/${era.slug}.jpg`;
  run("UPDATE eras SET cover_path = ?, updated_at = datetime('now') WHERE id = ?", [webPath, era.id]);
  results.push({ slug: era.slug, matched: chosen.title, source: chosen.source });
  console.log(`ok   ${era.slug} <- ${chosen.source}: ${chosen.title}`);
}

const matched = results.filter((r) => r.matched);
console.log(`\n${matched.length}/${results.length} eras now have artwork.`);
for (const r of results.filter((x) => !x.matched)) console.log(`miss ${r.slug}`);
