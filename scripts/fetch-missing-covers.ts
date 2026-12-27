import fs from "node:fs";
import path from "node:path";
import { loadEnv } from "../src/lib/server/env";

loadEnv();
const { all, run } = await import("../src/lib/server/db");

/**
 * Fills era artwork that is still missing. iTunes is searched first for the
 * official releases, then the public unreleased.world media archive is read
 * for fan-era thumbnails. Eras that already have a cover are never touched.
 */

interface Era {
  id: number;
  slug: string;
  name: string;
  cover_path: string | null;
}

const OUT_DIR = path.join(process.cwd(), "public", "media", "covers");
const ARCHIVE_PAGE = "https://www.unreleased.world/playboicarti/media";

const SEARCH_TERMS: Record<string, string[]> = {
  vultures: ["VULTURES 1 ¥$", "VULTURES Kanye West Ty Dolla Sign"],
  "004pf": ["004PF playboi carti", "playboi carti 004"],
};

function norm(value: string): string {
  return value
    .toLowerCase()
    .replace(/\[[^\]]*\]/g, " ")
    .replace(/\([^)]*\)/g, " ")
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

async function download(url: string, file: string): Promise<boolean> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(25_000), headers: { "user-agent": "Mozilla/5.0" } });
    if (!res.ok) return false;
    const type = res.headers.get("content-type") ?? "";
    if (!type.startsWith("image/")) return false;
    const bytes = Buffer.from(await res.arrayBuffer());
    if (bytes.length < 2500) return false;
    fs.writeFileSync(file, bytes);
    return true;
  } catch {
    return false;
  }
}

async function fromItunes(term: string): Promise<{ title: string; art: string }[]> {
  try {
    const res = await fetch(`https://itunes.apple.com/search?term=${encodeURIComponent(term)}&entity=album&limit=10&country=US`, {
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { results?: { collectionName?: string; artworkUrl100?: string; artistName?: string }[] };
    return (data.results ?? [])
      .filter((r) => r.collectionName && r.artworkUrl100)
      .map((r) => ({
        title: `${r.artistName ?? ""} ${r.collectionName}`,
        art: r.artworkUrl100!.replace(/\/\d+x\d+bb\./, "/1000x1000bb."),
      }));
  } catch {
    return [];
  }
}

async function archiveCovers(): Promise<Map<string, string>> {
  const found = new Map<string, string>();
  try {
    const res = await fetch(ARCHIVE_PAGE, { headers: { "user-agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(30_000) });
    if (!res.ok) return found;
    const html = (await res.text()).replace(/\\"/g, '"');
    const pattern = /"title":"([^"]{1,120})","artist_id":"[^"]*","cover_url":"(https:[^"]+)"/g;
    for (const match of html.matchAll(pattern)) {
      const key = norm(match[1]);
      if (key && !found.has(key)) found.set(key, match[2]);
    }
  } catch {
    /* archive unreachable */
  }
  return found;
}

fs.mkdirSync(OUT_DIR, { recursive: true });
const eras = all<Era>("SELECT id, slug, name, cover_path FROM eras WHERE cover_path IS NULL ORDER BY sort_order, name");
if (!eras.length) {
  console.log("All eras already have artwork.");
  process.exit(0);
}

const archive = await archiveCovers();
console.log(`archive covers: ${archive.size}`);

for (const era of eras) {
  const file = path.join(OUT_DIR, `${era.slug}.jpg`);
  let saved = false;

  for (const term of SEARCH_TERMS[era.slug] ?? [era.name]) {
    const hits = await fromItunes(term);
    const match = hits.find((hit) => norm(hit.title).includes(norm(era.name))) ?? hits[0];
    if (match && (await download(match.art, file))) {
      console.log(`ok   ${era.slug} <- iTunes: ${match.title}`);
      saved = true;
      break;
    }
  }

  if (!saved) {
    const key = norm(era.name);
    let url = archive.get(key);
    if (!url) {
      for (const [title, cover] of archive) {
        if (title.includes(key) || key.includes(title)) {
          url = cover;
          break;
        }
      }
    }
    if (url && (await download(url, file))) {
      console.log(`ok   ${era.slug} <- archive: ${url}`);
      saved = true;
    }
  }

  if (saved) {
    run("UPDATE eras SET cover_path = ?, updated_at = datetime('now') WHERE id = ?", [`/media/covers/${era.slug}.jpg`, era.id]);
  } else {
    console.log(`miss ${era.slug}`);
  }
}
