import fs from "node:fs";
import path from "node:path";
import { loadEnv } from "../src/lib/server/env";

loadEnv();
const { all, run } = await import("../src/lib/server/db");

/**
 * Second cover pass for fan eras that streaming catalogues do not carry.
 * Reads the public media archive of unreleased.world, takes the cover that
 * belongs to each era, downloads it and writes eras.cover_path.
 * Eras that already have artwork are left alone.
 */

interface Era {
  id: number;
  slug: string;
  name: string;
  cover_path: string | null;
}

const OUT_DIR = path.join(process.cwd(), "public", "media", "covers");
const PAGE = "https://www.unreleased.world/playboicarti/media";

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
    if (bytes.length < 3000) return false;
    fs.writeFileSync(file, bytes);
    return true;
  } catch {
    return false;
  }
}

const res = await fetch(PAGE, { headers: { "user-agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(30_000) });
if (!res.ok) {
  console.error(`Could not read ${PAGE}: ${res.status}`);
  process.exit(1);
}
const html = (await res.text()).replace(/\\"/g, '"');

const found = new Map<string, string>();
const pattern = /"title":"([^"]{1,120})","artist_id":"[^"]*","cover_url":"(https:[^"]+)"/g;
for (const match of html.matchAll(pattern)) {
  const key = norm(match[1]);
  if (key && !found.has(key)) found.set(key, match[2]);
}
console.log(`covers found in the archive: ${found.size}`);

fs.mkdirSync(OUT_DIR, { recursive: true });
const eras = all<Era>("SELECT id, slug, name, cover_path FROM eras ORDER BY sort_order, name");
let added = 0;

for (const era of eras) {
  if (era.cover_path) continue;
  const key = norm(era.name);
  let url = found.get(key);
  if (!url) {
    // Fall back to a title that contains the era name (or the other way round).
    for (const [title, cover] of found) {
      if (title.includes(key) || key.includes(title)) {
        url = cover;
        break;
      }
    }
  }
  if (!url) {
    console.log(`miss ${era.slug}`);
    continue;
  }
  const file = path.join(OUT_DIR, `${era.slug}.jpg`);
  if (!(await download(url, file))) {
    console.log(`fail ${era.slug} ${url}`);
    continue;
  }
  run("UPDATE eras SET cover_path = ?, updated_at = datetime('now') WHERE id = ?", [`/media/covers/${era.slug}.jpg`, era.id]);
  added++;
  console.log(`ok   ${era.slug} <- ${url}`);
}

console.log(`\nadded ${added} covers from the fan archive.`);
