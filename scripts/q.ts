import { loadEnv } from "../src/lib/server/env";
loadEnv();
const { all } = await import("../src/lib/server/db");
const sql = process.argv[2] ?? "SELECT 1";
for (const r of all(sql)) console.log(JSON.stringify(r));
