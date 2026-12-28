import { DatabaseSync } from "node:sqlite";
import { gunzipSync, gzipSync } from "node:zlib";
import fs from "node:fs";
import path from "node:path";
import { get as blobGet, put as blobPut } from "@vercel/blob";

/**
 * SQLite access layer. One connection per process, WAL journal, foreign keys on.
 * Migrations are additive and idempotent; they run on first access.
 *
 * Vercel gives every function instance a private /tmp folder, so a plain SQLite
 * file forgets writes when the next request lands on another instance. To keep
 * accounts, profiles, lyrics, deletes and Jam rooms, each request loads the
 * latest snapshot from Vercel Blob and writes it back after a change.
 */

export type Row = Record<string, unknown>;

const SNAPSHOT_PATH = "cartifm/cartifm.db.gz";
const TMP_DB = path.join("/tmp", "cartifm.db");

const DB_PATH = process.env.DATABASE_PATH
  ? path.isAbsolute(process.env.DATABASE_PATH)
    ? process.env.DATABASE_PATH
    : path.join(process.cwd(), process.env.DATABASE_PATH)
  : path.join(process.cwd(), "data", "cartifm.db");

declare global {
  // eslint-disable-next-line no-var
  var __cartiDb: DatabaseSync | undefined;
  // eslint-disable-next-line no-var
  var __cartiMigrated: boolean | undefined;
  // eslint-disable-next-line no-var
  var __cartiDirty: boolean | undefined;
  // eslint-disable-next-line no-var
  var __cartiRemoteEtag: string | undefined;
  // eslint-disable-next-line no-var
  var __cartiLastPull: number | undefined;
  // eslint-disable-next-line no-var
  var __cartiQueue: Promise<unknown> | undefined;
}

function remoteDbEnabled(): boolean {
  return Boolean(process.env.VERCEL && process.env.BLOB_READ_WRITE_TOKEN);
}

/** Runs tasks one at a time, so a pull never closes a database in use. */
export function withDbLock<T>(task: () => Promise<T>): Promise<T> {
  const previous = globalThis.__cartiQueue ?? Promise.resolve();
  const run = previous.then(task, task);
  globalThis.__cartiQueue = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

function closeDb() {
  try {
    globalThis.__cartiDb?.close();
  } catch {
    /* already closed */
  }
  globalThis.__cartiDb = undefined;
  globalThis.__cartiMigrated = false;
}

function migrate(db: DatabaseSync) {
  if (globalThis.__cartiMigrated) return;
  try {
    db.exec(`PRAGMA journal_mode = WAL;`);
  } catch {
    /* read-only filesystem (e.g. Vercel) */
  }
  db.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;

    CREATE TABLE IF NOT EXISTS eras (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      description TEXT DEFAULT '',
      period_start TEXT,
      period_end TEXT,
      accent TEXT,
      cover_path TEXT,
      sort_order INTEGER DEFAULT 100,
      is_hidden INTEGER DEFAULT 0,
      manual INTEGER DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS songs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      era_id INTEGER NOT NULL REFERENCES eras(id) ON DELETE CASCADE,
      group_key TEXT NOT NULL,
      version_key TEXT NOT NULL,
      title TEXT NOT NULL,
      artist TEXT,
      producers TEXT DEFAULT '[]',
      features TEXT DEFAULT '[]',
      alt_titles TEXT DEFAULT '[]',
      notes TEXT DEFAULT '',
      tags TEXT DEFAULT '[]',
      recording_type TEXT,
      quality TEXT,
      availability TEXT,
      release_status TEXT DEFAULT 'unreleased',
      duration_sec INTEGER,
      leak_date TEXT,
      file_date TEXT,
      selected_source TEXT,
      source_locked INTEGER DEFAULT 0,
      audio_status TEXT DEFAULT 'unknown',
      play_count INTEGER DEFAULT 0,
      content_hash TEXT,
      archived INTEGER DEFAULT 0,
      is_canonical INTEGER DEFAULT 1,
      manual_overrides TEXT DEFAULT '{}',
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now')),
      UNIQUE (group_key, version_key)
    );
    CREATE INDEX IF NOT EXISTS idx_songs_era ON songs(era_id);
    CREATE INDEX IF NOT EXISTS idx_songs_group ON songs(group_key);
    CREATE INDEX IF NOT EXISTS idx_songs_plays ON songs(play_count DESC);
    CREATE INDEX IF NOT EXISTS idx_songs_title ON songs(title COLLATE NOCASE);

    CREATE TABLE IF NOT EXISTS song_sources (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      song_id INTEGER NOT NULL REFERENCES songs(id) ON DELETE CASCADE,
      tracker TEXT NOT NULL,
      source_url TEXT NOT NULL,
      audio_url TEXT,
      filename TEXT,
      quality TEXT,
      availability TEXT,
      duration_sec INTEGER,
      verify_status TEXT DEFAULT 'unverified',
      verified_at TEXT,
      fail_count INTEGER DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now')),
      UNIQUE (song_id, source_url)
    );
    CREATE INDEX IF NOT EXISTS idx_sources_song ON song_sources(song_id);

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE NOT NULL,
      email TEXT UNIQUE,
      display_name TEXT,
      password_hash TEXT NOT NULL,
      avatar_path TEXT,
      bio TEXT DEFAULT '',
      role TEXT NOT NULL DEFAULT 'member',
      permissions_extra TEXT DEFAULT '[]',
      privacy TEXT DEFAULT '{"publicProfile":true,"publicActivity":false,"discordRpc":true,"hideSongTitle":false,"hideEra":false}',
      is_public INTEGER DEFAULT 1,
      banned INTEGER DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now')),
      last_seen_at TEXT
    );
    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT DEFAULT (datetime('now')),
      expires_at TEXT NOT NULL,
      user_agent TEXT
    );
    CREATE TABLE IF NOT EXISTS password_resets (
      token TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at TEXT NOT NULL,
      used INTEGER DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS email_verifications (
      token TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at TEXT NOT NULL,
      used INTEGER DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS likes (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      song_id INTEGER NOT NULL REFERENCES songs(id) ON DELETE CASCADE,
      created_at TEXT DEFAULT (datetime('now')),
      PRIMARY KEY (user_id, song_id)
    );
    CREATE TABLE IF NOT EXISTS era_favorites (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      era_id INTEGER NOT NULL REFERENCES eras(id) ON DELETE CASCADE,
      created_at TEXT DEFAULT (datetime('now')),
      PRIMARY KEY (user_id, era_id)
    );
    CREATE TABLE IF NOT EXISTS plays (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER,
      session_key TEXT,
      song_id INTEGER NOT NULL REFERENCES songs(id) ON DELETE CASCADE,
      played_at TEXT DEFAULT (datetime('now')),
      ms_played INTEGER DEFAULT 0,
      completed INTEGER DEFAULT 0,
      skipped INTEGER DEFAULT 0,
      source TEXT,
      device TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_plays_user_time ON plays(user_id, played_at DESC);
    CREATE INDEX IF NOT EXISTS idx_plays_song ON plays(song_id);

    CREATE TABLE IF NOT EXISTS playlists (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      description TEXT DEFAULT '',
      cover_path TEXT,
      is_public INTEGER DEFAULT 0,
      is_collab INTEGER DEFAULT 0,
      smart_rules TEXT,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS playlist_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      playlist_id INTEGER NOT NULL REFERENCES playlists(id) ON DELETE CASCADE,
      song_id INTEGER NOT NULL REFERENCES songs(id) ON DELETE CASCADE,
      position INTEGER NOT NULL,
      added_by INTEGER,
      created_at TEXT DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_playlist_items ON playlist_items(playlist_id, position);

    CREATE TABLE IF NOT EXISTS presets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      data TEXT NOT NULL,
      scope TEXT DEFAULT 'global',
      song_id INTEGER,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS mixes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      description TEXT DEFAULT '',
      is_public INTEGER DEFAULT 0,
      items TEXT NOT NULL DEFAULT '[]',
      settings TEXT DEFAULT '{}',
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS announcements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      author_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      cover_path TEXT,
      category TEXT NOT NULL DEFAULT 'News',
      priority TEXT NOT NULL DEFAULT 'normal',
      pinned INTEGER DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'published',
      publish_at TEXT DEFAULT (datetime('now')),
      expires_at TEXT,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS announcement_reads (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      announcement_id INTEGER NOT NULL REFERENCES announcements(id) ON DELETE CASCADE,
      read_at TEXT DEFAULT (datetime('now')),
      PRIMARY KEY (user_id, announcement_id)
    );

    CREATE TABLE IF NOT EXISTS lyrics (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      song_id INTEGER UNIQUE NOT NULL REFERENCES songs(id) ON DELETE CASCADE,
      source TEXT DEFAULT '',
      synced INTEGER DEFAULT 0,
      lines TEXT NOT NULL DEFAULT '[]',
      status TEXT DEFAULT 'published',
      updated_by INTEGER,
      updated_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS lyric_submissions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      song_id INTEGER NOT NULL REFERENCES songs(id) ON DELETE CASCADE,
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      lines TEXT NOT NULL,
      note TEXT DEFAULT '',
      status TEXT DEFAULT 'pending',
      created_at TEXT DEFAULT (datetime('now')),
      reviewed_by INTEGER
    );

    CREATE TABLE IF NOT EXISTS reports (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      reporter_id INTEGER,
      target_type TEXT NOT NULL,
      target_id TEXT NOT NULL,
      reason TEXT NOT NULL,
      status TEXT DEFAULT 'open',
      notes TEXT DEFAULT '',
      created_at TEXT DEFAULT (datetime('now')),
      resolved_by INTEGER
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      actor_id INTEGER,
      action TEXT NOT NULL,
      target TEXT,
      details TEXT DEFAULT '',
      created_at TEXT DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_audit_time ON audit_logs(created_at DESC);

    CREATE TABLE IF NOT EXISTS sync_runs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      started_at TEXT DEFAULT (datetime('now')),
      finished_at TEXT,
      status TEXT DEFAULT 'running',
      trigger TEXT DEFAULT 'manual',
      added INTEGER DEFAULT 0,
      updated INTEGER DEFAULT 0,
      unchanged INTEGER DEFAULT 0,
      removed INTEGER DEFAULT 0,
      errors TEXT DEFAULT '[]',
      detail TEXT DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS tracker_state (
      key TEXT PRIMARY KEY,
      value TEXT
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT
    );
    CREATE TABLE IF NOT EXISTS feature_flags (
      key TEXT PRIMARY KEY,
      enabled INTEGER DEFAULT 0,
      description TEXT DEFAULT ''
    );
    CREATE TABLE IF NOT EXISTS follows (
      follower_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      following_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT DEFAULT (datetime('now')),
      PRIMARY KEY (follower_id, following_id)
    );
    CREATE TABLE IF NOT EXISTS ratings (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      song_id INTEGER NOT NULL REFERENCES songs(id) ON DELETE CASCADE,
      value INTEGER NOT NULL,
      created_at TEXT DEFAULT (datetime('now')),
      PRIMARY KEY (user_id, song_id)
    );
    CREATE TABLE IF NOT EXISTS reactions (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      song_id INTEGER NOT NULL REFERENCES songs(id) ON DELETE CASCADE,
      emoji TEXT NOT NULL,
      created_at TEXT DEFAULT (datetime('now')),
      PRIMARY KEY (user_id, song_id, emoji)
    );
    CREATE TABLE IF NOT EXISTS jam_rooms (
      id TEXT PRIMARY KEY,
      code TEXT UNIQUE NOT NULL,
      host_id INTEGER,
      host_name TEXT,
      name TEXT NOT NULL,
      settings TEXT DEFAULT '{}',
      state TEXT DEFAULT '{}',
      is_public INTEGER DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now')),
      closed_at TEXT
    );
    CREATE TABLE IF NOT EXISTS integrations (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      provider TEXT NOT NULL,
      username TEXT,
      secret TEXT,
      enabled INTEGER DEFAULT 1,
      created_at TEXT DEFAULT (datetime('now')),
      PRIMARY KEY (user_id, provider)
    );
    CREATE TABLE IF NOT EXISTS dj_feedback (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER,
      session_key TEXT,
      action TEXT NOT NULL,
      song_id INTEGER,
      era_id INTEGER,
      created_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS jam_participants (
      room_code TEXT NOT NULL,
      participant_id TEXT NOT NULL,
      name TEXT NOT NULL,
      role TEXT DEFAULT 'guest',
      last_seen TEXT DEFAULT (datetime('now')),
      PRIMARY KEY (room_code, participant_id)
    );
    CREATE TABLE IF NOT EXISTS local_files (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      size INTEGER,
      mime TEXT,
      created_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS scrobbles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      song_id INTEGER NOT NULL REFERENCES songs(id) ON DELETE CASCADE,
      played_at TEXT NOT NULL,
      status TEXT DEFAULT 'pending',
      attempts INTEGER DEFAULT 0,
      error TEXT,
      created_at TEXT DEFAULT (datetime('now')),
      UNIQUE (user_id, song_id, played_at)
    );
  `);

  // Additive columns for databases created before the feature existed.
  const songColumns = (db.prepare("PRAGMA table_info(songs)").all() as { name: string }[]).map((c) => c.name);
  if (!songColumns.includes("is_canonical")) {
    db.exec("ALTER TABLE songs ADD COLUMN is_canonical INTEGER DEFAULT 1");
  }
  db.exec("CREATE INDEX IF NOT EXISTS idx_songs_canonical ON songs(is_canonical)");

  const subColumns = (db.prepare("PRAGMA table_info(lyric_submissions)").all() as { name: string }[]).map((c) => c.name);
  if (!subColumns.includes("source")) {
    db.exec("ALTER TABLE lyric_submissions ADD COLUMN source TEXT DEFAULT 'Community'");
  }

  globalThis.__cartiMigrated = true;
}

/**
 * Vercel functions get a read-only filesystem except for /tmp. Copy the bundled
 * database into /tmp once per instance so every route can open it read-write.
 */
function vercelDbPath(): string {
  const target = TMP_DB;
  try {
    if (fs.existsSync(target)) return target;
  } catch {
    return target;
  }
  const candidates = [
    path.join(process.cwd(), "data", "cartifm.db"),
    path.join(process.cwd(), "..", "data", "cartifm.db"),
    path.join(process.cwd(), ".next", "standalone", "data", "cartifm.db"),
  ];
  const source = candidates.find((candidate) => {
    try {
      return fs.existsSync(candidate);
    } catch {
      return false;
    }
  });
  if (!source) throw new Error("Bundled database was not found in the deployment.");
  fs.copyFileSync(source, target);
  return target;
}

/** Saves the current database file to Vercel Blob. */
async function pushSnapshot(): Promise<void> {
  if (!remoteDbEnabled() || !globalThis.__cartiDirty) return;
  const db = globalThis.__cartiDb;
  if (!db) return;
  globalThis.__cartiDirty = false;
  try {
    try {
      db.exec("PRAGMA wal_checkpoint(TRUNCATE);");
    } catch {
      /* busy */
    }
    if (!fs.existsSync(TMP_DB)) return;
    const gz = gzipSync(fs.readFileSync(TMP_DB), { level: 6 });
    const options = {
      access: "private" as const,
      contentType: "application/gzip",
      addRandomSuffix: false,
      allowOverwrite: true,
      abortSignal: AbortSignal.timeout(15_000),
    };
    try {
      const result = await blobPut(SNAPSHOT_PATH, gz, {
        ...options,
        ...(globalThis.__cartiRemoteEtag ? { ifMatch: globalThis.__cartiRemoteEtag } : {}),
      });
      globalThis.__cartiRemoteEtag = result.etag;
    } catch {
      // Another instance saved in the same moment. Keep the newest local copy.
      const result = await blobPut(SNAPSHOT_PATH, gz, options);
      globalThis.__cartiRemoteEtag = result.etag;
    }
  } catch (error) {
    globalThis.__cartiDirty = true;
    console.error("[db] snapshot upload failed", error);
  }
}

/** Loads the newest snapshot from Vercel Blob before a request reads the data. */
async function pullSnapshot(): Promise<void> {
  if (!remoteDbEnabled()) return;
  if (globalThis.__cartiDirty) await pushSnapshot();
  try {
    const result = await blobGet(SNAPSHOT_PATH, {
      access: "private",
      useCache: false,
      abortSignal: AbortSignal.timeout(10_000),
      ...(globalThis.__cartiRemoteEtag ? { ifNoneMatch: globalThis.__cartiRemoteEtag } : {}),
    });
    if (!result || result.statusCode === 304 || !result.stream) return;
    const gz = Buffer.from(await new Response(result.stream).arrayBuffer());
    const raw = gunzipSync(gz);
    closeDb();
    for (const suffix of ["", "-wal", "-shm"]) {
      try {
        fs.rmSync(`${TMP_DB}${suffix}`, { force: true });
      } catch {
        /* ignore */
      }
    }
    fs.writeFileSync(TMP_DB, raw);
    globalThis.__cartiRemoteEtag = result.blob.etag;
  } catch (error) {
    console.error("[db] snapshot download failed", error);
  }
}

/**
 * Call before a request reads the database. It runs inside the lock that
 * handler() takes, so it must not take the lock again.
 */
export function syncDbIn(): Promise<void> {
  if (!remoteDbEnabled()) return Promise.resolve();
  const now = Date.now();
  if (now - (globalThis.__cartiLastPull ?? 0) < 700) return Promise.resolve();
  globalThis.__cartiLastPull = now;
  return pullSnapshot();
}

/** Call after a request that may have changed the database. Also runs inside the handler lock. */
export function syncDbOut(): Promise<void> {
  if (!remoteDbEnabled() || !globalThis.__cartiDirty) return Promise.resolve();
  return pushSnapshot();
}

export function getDb(): DatabaseSync {
  if (!globalThis.__cartiDb) {
    if (process.env.VERCEL) {
      const db = new DatabaseSync(vercelDbPath());
      globalThis.__cartiDb = db;
      migrate(db);
      return db;
    }
    try { fs.mkdirSync(path.dirname(DB_PATH), { recursive: true }); } catch { /* read-only */ }
    const db = new DatabaseSync(DB_PATH);
    globalThis.__cartiDb = db;
    migrate(db);
  }
  return globalThis.__cartiDb!;
}

export function all<T = Row>(sql: string, params: unknown[] = []): T[] {
  return getDb()
    .prepare(sql)
    .all(...(params as never[])) as T[];
}

export function get<T = Row>(sql: string, params: unknown[] = []): T | undefined {
  return getDb()
    .prepare(sql)
    .get(...(params as never[])) as T | undefined;
}

export function run(sql: string, params: unknown[] = []) {
  const result = getDb()
    .prepare(sql)
    .run(...(params as never[]));
  globalThis.__cartiDirty = true;
  return result;
}

export function tx<T>(fn: () => T): T {
  const db = getDb();
  db.exec("BEGIN");
  try {
    const out = fn();
    db.exec("COMMIT");
    return out;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export function json<T>(value: unknown, fallback: T): T {
  if (typeof value !== "string" || !value) return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

export function nowIso(): string {
  return new Date().toISOString();
}
