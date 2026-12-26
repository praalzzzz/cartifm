import fs from "node:fs";
import path from "node:path";
import { loadEnv } from "../src/lib/server/env";

loadEnv();
const { run } = await import("../src/lib/server/db");

const OUT_DIR = path.join(process.cwd(), "public", "media", "covers");
fs.mkdirSync(OUT_DIR, { recursive: true });

const items: { slug: string; url: string; note: string }[] = [
  { slug: "tmb-collab", url: "https://audio.unreleased.world/covers/playboi-carti/collaboration-with-trapmoneybenny-6a4e15f1eb.png", note: "tracker era thumbnail" },
  { slug: "digital-nas-collab", url: "https://audio.unreleased.world/covers/playboi-carti/collaboration-with-digital-nas-cadf8927ef.jpg", note: "tracker era thumbnail" },
  { slug: "no-pressure", url: "https://audio.unreleased.world/covers/playboi-carti/no-pressure-e2733a7bdb.png", note: "tracker era thumbnail" },
  { slug: "rich-the-kid-collab", url: "https://audio.unreleased.world/covers/playboi-carti/no-pressure-e2733a7bdb.png", note: "tracker era thumbnail (site reuses this image for the era)" },
  { slug: "killing-me-softly", url: "https://64.media.tumblr.com/tumblr_lkbw3lLxAd1qfnd2oo1_500.jpg", note: "the era's own artwork, per the tracker (Nas NASIR image)" },
];

for (const item of items) {
  const file = path.join(OUT_DIR, `${item.slug}.jpg`);
  try {
    const res = await fetch(item.url, { signal: AbortSignal.timeout(25_000), headers: { "user-agent": "Mozilla/5.0" } });
    if (!res.ok) { console.log(`fail ${item.slug}: HTTP ${res.status}`); continue; }
    const type = res.headers.get("content-type") ?? "";
    if (!type.startsWith("image/")) { console.log(`fail ${item.slug}: not an image (${type})`); continue; }
    const bytes = Buffer.from(await res.arrayBuffer());
    if (bytes.length < 2000) { console.log(`fail ${item.slug}: too small`); continue; }
    fs.writeFileSync(file, bytes);
    run("UPDATE eras SET cover_path = ?, updated_at = datetime('now') WHERE slug = ?", [`/media/covers/${item.slug}.jpg`, item.slug]);
    console.log(`ok   ${item.slug} <- ${item.url} (${item.note})`);
  } catch (error) {
    console.log(`fail ${item.slug}: ${error instanceof Error ? error.message : error}`);
  }
}
