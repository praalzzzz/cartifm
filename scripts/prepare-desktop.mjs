import fs from "node:fs";
import path from "node:path";

/**
 * Assembles the folder the desktop build ships: the Next standalone server,
 * the static assets, the custom server with WebSocket support and a seed
 * database. Run after `next build`.
 */

const root = process.cwd();
const standalone = path.join(root, ".next", "standalone");
const copy = (from, to) => {
  if (!fs.existsSync(from)) {
    console.warn(`skip (missing): ${from}`);
    return;
  }
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.cpSync(from, to, { recursive: true });
  console.log(`copied ${path.relative(root, from)} -> ${path.relative(root, to)}`);
};

if (!fs.existsSync(standalone)) {
  console.error("No .next/standalone folder. Run `npm run build` first.");
  process.exit(1);
}

copy(path.join(root, "public"), path.join(standalone, "public"));
copy(path.join(root, ".next", "static"), path.join(standalone, ".next", "static"));
copy(path.join(root, "server.mjs"), path.join(standalone, "server.mjs"));
copy(path.join(root, "node_modules", "ws"), path.join(standalone, "node_modules", "ws"));
copy(path.join(root, "data", "cartifm.db"), path.join(standalone, "data", "cartifm.db"));
console.log("desktop folder is ready at .next/standalone");
