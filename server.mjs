/**
 * Custom Next.js server.
 *
 * It serves the app and upgrades /api/jam/ws to a WebSocket. Jam state is
 * authoritative in SQLite (written by the HTTP API); this socket only pushes
 * room snapshots when the stored state version changes, and records presence.
 */
import { createServer } from "node:http";
import { parse } from "node:url";
import next from "next";
import { WebSocketServer } from "ws";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const dev = process.env.NODE_ENV !== "production";
const port = Number(process.env.PORT) > 0 ? Number(process.env.PORT) : 3000;
const hostname = dev ? "127.0.0.1" : "127.0.0.1";
const app = next({ dev, hostname, port });
const handle = app.getRequestHandler();

const dbPath = process.env.DATABASE_PATH
  ? path.isAbsolute(process.env.DATABASE_PATH)
    ? process.env.DATABASE_PATH
    : path.join(process.cwd(), process.env.DATABASE_PATH)
  : path.join(process.cwd(), "data", "cartifm.db");

let db = null;
function getDb() {
  if (db) return db;
  try {
    db = new DatabaseSync(dbPath);
    db.exec("PRAGMA busy_timeout = 4000;");
  } catch (error) {
    console.warn("[jam] database unavailable:", error.message);
    db = null;
  }
  return db;
}

function readRoom(code) {
  const database = getDb();
  if (!database) return null;
  try {
    const row = database.prepare("SELECT code, name, host_id, host_name, settings, state, closed_at FROM jam_rooms WHERE code = ?").get(code.toUpperCase());
    if (!row || row.closed_at) return { closed: true };
    const participants = database
      .prepare("SELECT participant_id, name, role FROM jam_participants WHERE room_code = ? AND last_seen > datetime('now', '-45 seconds')")
      .all(code.toUpperCase());
    return {
      code: row.code,
      name: row.name,
      hostId: row.host_id,
      hostName: row.host_name,
      settings: JSON.parse(row.settings || "{}"),
      state: JSON.parse(row.state || "{}"),
      participants,
      closed: false,
    };
  } catch {
    return null;
  }
}

function touch(code, participantId, name) {
  const database = getDb();
  if (!database) return;
  try {
    database
      .prepare(
        `INSERT INTO jam_participants (room_code, participant_id, name, last_seen) VALUES (?, ?, ?, datetime('now'))
         ON CONFLICT(room_code, participant_id) DO UPDATE SET last_seen = datetime('now'), name = excluded.name`,
      )
      .run(code.toUpperCase(), participantId, String(name || "Guest").slice(0, 40));
  } catch {
    /* ignore presence errors */
  }
}

app.prepare().then(() => {
  const server = createServer((req, res) => {
    handle(req, res, parse(req.url ?? "/", true));
  });

  const wss = new WebSocketServer({ noServer: true });

  server.on("upgrade", (req, socket, head) => {
    const url = new URL(req.url ?? "/", `http://${req.headers.host}`);
    if (url.pathname !== "/api/jam/ws") {
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      const code = (url.searchParams.get("code") ?? "").toUpperCase();
      const participantId = (url.searchParams.get("participantId") ?? "").slice(0, 64) || "anon";
      const name = (url.searchParams.get("name") ?? "Guest").slice(0, 40);
      let lastVersion = -1;
      let closed = false;

      const send = (payload) => {
        if (ws.readyState === 1) ws.send(JSON.stringify(payload));
      };

      touch(code, participantId, name);

      const tick = async () => {
        if (closed) return;
        const room = readRoom(code);
        if (!room) {
          send({ type: "error", message: "Room not found" });
          return;
        }
        if (room.closed) {
          send({ type: "closed" });
          closed = true;
          clearInterval(interval);
          ws.close();
          return;
        }
        if (room.state?.version !== lastVersion) {
          lastVersion = room.state?.version ?? 0;
          send({ type: "state", room });
        } else {
          send({ type: "presence", participants: room.participants });
        }
      };

      const interval = setInterval(tick, 800);
      void tick();

      ws.on("message", (raw) => {
        try {
          const msg = JSON.parse(raw.toString());
          if (msg.type === "ping") {
            touch(code, participantId, name);
            send({ type: "pong", at: Date.now() });
          }
        } catch {
          /* ignore malformed frames */
        }
      });

      ws.on("close", () => {
        closed = true;
        clearInterval(interval);
        const database = getDb();
        if (database) {
          try {
            database.prepare("DELETE FROM jam_participants WHERE room_code = ? AND participant_id = ?").run(code, participantId);
          } catch {
            /* ignore */
          }
        }
      });
    });
  });

  server.listen(port, hostname, () => {
    console.log(`> CARTIFM ready on http://${hostname}:${port} (${dev ? "development" : "production"})`);
    scheduleTrackerSync();
  });
});

/** Optional background tracker sync, controlled by TRACKER_SYNC_MINUTES. */
function scheduleTrackerSync() {
  const minutes = Number(process.env.TRACKER_SYNC_MINUTES ?? 0);
  if (!minutes || minutes < 5) return;
  const runSync = async () => {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/api/internal/sync`, {
        method: "POST",
        headers: { "x-internal-token": process.env.APP_SECRET ?? "" },
      });
      console.log("[sync]", res.status);
    } catch (error) {
      console.warn("[sync] failed:", error.message);
    }
  };
  setTimeout(runSync, 20_000);
  setInterval(runSync, minutes * 60_000);
}
