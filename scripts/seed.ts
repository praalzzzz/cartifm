import { loadEnv } from "../src/lib/server/env";
loadEnv();
const { run, get } = await import("../src/lib/server/db");
const { hashPassword } = await import("../src/lib/server/auth");

const username = (process.env.OWNER_USERNAME ?? "owner").toLowerCase();
const email = process.env.OWNER_EMAIL ?? "owner@cartifm.local";
const password = process.env.OWNER_PASSWORD ?? "change-me-now-8";

const existing = get<{ id: number }>("SELECT id FROM users WHERE username = ? OR role = 'owner'", [username]);
let ownerId: number;
if (existing) {
  ownerId = existing.id;
  console.log("Owner already exists:", ownerId);
  if (process.env.OWNER_RESET_PASSWORD === "1") {
    run("UPDATE users SET password_hash = ? WHERE id = ?", [hashPassword(password), ownerId]);
    console.log("Owner password reset.");
  }
} else {
  const info = run(
    "INSERT INTO users (username, email, display_name, password_hash, role, bio) VALUES (?, ?, ?, ?, 'owner', ?)",
    [username, email, "CARTIFM Owner", hashPassword(password), "Runs the vault."],
  );
  ownerId = Number(info.lastInsertRowid);
  console.log("Owner created:", username, "(id " + ownerId + ")");
}

for (const [key, enabled, description] of [
  ["jam", 1, "Shared listening rooms and WebSocket sync"],
  ["lastfm", 1, "Last.fm scrobbling (needs API keys)"],
  ["downloads", 1, "Download audio to the user device"],
  ["auto_sync", 1, "Background tracker synchronization"],
  ["announcements", 1, "Announcement publishing"],
] as const) {
  run("INSERT INTO feature_flags (key, enabled, description) VALUES (?, ?, ?) ON CONFLICT(key) DO NOTHING", [key, enabled, description]);
}

const announcement = get<{ id: number }>("SELECT id FROM announcements LIMIT 1");
if (!announcement) {
  run(
    `INSERT INTO announcements (author_id, title, body, category, priority, pinned, status, publish_at)
     VALUES (?, ?, ?, 'Platform Update', 'normal', 1, 'published', datetime('now'))`,
    [
      ownerId,
      "Welcome to CARTIFM",
      "The catalogue is synced from the two community trackers. Open Eras to browse by project, or Search for a title.\n\nRecordings without a playable source are marked honestly. Audio that plays is streamed from the external source, not stored here.\n\nStaff can edit this announcement, change roles and run tracker sync from the admin dashboard.",
    ],
  );
  console.log("Welcome announcement created.");
}

console.log("Seed complete.");
