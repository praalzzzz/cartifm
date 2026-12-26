import { loadEnv } from "../src/lib/server/env";
loadEnv();
const { all, get } = await import("../src/lib/server/db");

const q = <T = unknown>(sql: string) => all<T>(sql);

console.log("eras (tracks / playable):");
for (const e of q<{ name: string; n: number; ready: number }>(
  "SELECT e.name, COUNT(s.id) n, SUM(CASE WHEN s.audio_status='ready' THEN 1 ELSE 0 END) ready FROM eras e LEFT JOIN songs s ON s.era_id=e.id AND s.archived=0 GROUP BY e.id ORDER BY n DESC",
)) {
  console.log(` ${String(e.n).padStart(4)} ${String(e.ready ?? 0).padStart(4)}  ${e.name}`);
}
console.log("\naudio status:", q("SELECT audio_status, COUNT(*) n FROM songs GROUP BY audio_status"));
console.log(
  "multi-tracker songs:",
  get("SELECT COUNT(*) n FROM (SELECT song_id FROM song_sources GROUP BY song_id HAVING COUNT(DISTINCT tracker) > 1)"),
);
console.log("selected source:", q("SELECT selected_source, COUNT(*) n FROM songs GROUP BY selected_source"));
console.log("\nsamples:");
for (const s of q("SELECT s.id,s.title,s.version_key,s.quality,s.availability,s.duration_sec,e.name era FROM songs s JOIN eras e ON e.id=s.era_id WHERE s.audio_status='ready' LIMIT 12")) {
  console.log(JSON.stringify(s));
}
console.log("\nversion groups:");
for (const d of q("SELECT group_key, COUNT(*) c, GROUP_CONCAT(version_key) v FROM songs GROUP BY group_key HAVING c>1 LIMIT 8")) {
  console.log(JSON.stringify(d));
}
