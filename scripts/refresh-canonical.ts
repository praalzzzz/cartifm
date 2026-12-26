import { loadEnv } from "../src/lib/server/env";
loadEnv();
const { recomputeCanonical } = await import("../src/lib/server/canonical");
const { get } = await import("../src/lib/server/db");

const changed = recomputeCanonical();
const active = get<{ n: number }>("SELECT COUNT(*) AS n FROM songs WHERE archived = 0")?.n ?? 0;
const canonical = get<{ n: number }>("SELECT COUNT(*) AS n FROM songs WHERE archived = 0 AND is_canonical = 1")?.n ?? 0;
const groups = get<{ n: number }>("SELECT COUNT(DISTINCT group_key) AS n FROM songs WHERE archived = 0")?.n ?? 0;
console.log(`rows changed: ${changed}`);
console.log(`active songs: ${active}, groups: ${groups}, canonical: ${canonical}, duplicates hidden: ${active - canonical}`);
