import { loadEnv } from "../src/lib/server/env";
loadEnv();
const { syncTrackers } = await import("../src/lib/server/importer");
const { get } = await import("../src/lib/server/db");

const started = Date.now();
const result = await syncTrackers("manual");
const songs = get<{ n: number }>("SELECT COUNT(*) AS n FROM songs WHERE archived = 0");
const sources = get<{ n: number }>("SELECT COUNT(*) AS n FROM song_sources");
const eras = get<{ n: number }>("SELECT COUNT(*) AS n FROM eras");
console.log(
  JSON.stringify(
    {
      status: result.status,
      seconds: Math.round((Date.now() - started) / 100) / 10,
      added: result.added,
      updated: result.updated,
      unchanged: result.unchanged,
      archived: result.archived,
      perTracker: result.perTracker,
      errors: result.errors,
      songs: songs?.n,
      sources: sources?.n,
      eras: eras?.n,
    },
    null,
    2,
  ),
);
process.exit(result.status === "ok" ? 0 : 1);
