const { app, BrowserWindow, shell, dialog } = require("electron");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const net = require("node:net");
const path = require("node:path");

/**
 * Desktop wrapper. It starts the CARTIFM server inside the app folder and
 * opens it in a window. The database lives in the user data folder so the
 * installed app keeps its own copy.
 *
 * It also bridges Discord Rich Presence: the web player posts its now-playing
 * state to /api/desktop/presence, and this process forwards it over the local
 * Discord IPC socket. No extra npm package is needed.
 */

let serverProcess = null;
let mainWindow = null;
let localUrl = "";

function freePort(start) {
  return new Promise((resolve) => {
    const tryPort = (port) => {
      const test = net.createServer();
      test.once("error", () => tryPort(port + 1));
      test.once("listening", () => test.close(() => resolve(port)));
      test.listen(port, "127.0.0.1");
    };
    tryPort(start);
  });
}

function appRoot() {
  return app.isPackaged ? path.join(process.resourcesPath, "server") : path.join(__dirname, "..");
}

function appIcon() {
  const candidates = app.isPackaged
    ? [path.join(process.resourcesPath, "icon.png"), path.join(process.resourcesPath, "icon.ico")]
    : [path.join(__dirname, "..", "public", "icon-512.png"), path.join(__dirname, "..", "build", "icon.png")];
  return candidates.find((candidate) => fs.existsSync(candidate));
}

function prepareDatabase() {
  const target = path.join(app.getPath("userData"), "cartifm.db");
  if (fs.existsSync(target)) return target;
  const seed = app.isPackaged
    ? path.join(process.resourcesPath, "seed", "cartifm.db")
    : path.join(__dirname, "..", "data", "cartifm.db");
  fs.mkdirSync(path.dirname(target), { recursive: true });
  if (fs.existsSync(seed)) fs.copyFileSync(seed, target);
  return target;
}

async function waitForServer(url, timeoutMs = 90_000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(2000) });
      if (res.ok) return true;
    } catch {
      /* not up yet */
    }
    await new Promise((resolve) => setTimeout(resolve, 400));
  }
  return false;
}

/* ----------------------------- Discord RPC ------------------------------ */

class DiscordRpc {
  constructor() {
    this.socket = null;
    this.clientId = null;
    this.ready = false;
    this.connecting = false;
    this.lastActivity = "";
    this.connectedAt = 0;
  }

  ipcPaths() {
    if (process.platform === "win32") {
      return Array.from({ length: 10 }, (_, i) => `\\\\?\\pipe\\discord-ipc-${i}`);
    }
    const base = process.env.XDG_RUNTIME_DIR || process.env.TMPDIR || "/tmp";
    const flatpak = process.env.XDG_RUNTIME_DIR ? `${process.env.XDG_RUNTIME_DIR}/app/com.discordapp.Discord` : null;
    const dirs = [base, flatpak, "/tmp", "/var/run/user"].filter(Boolean);
    const paths = [];
    for (const dir of dirs) for (let i = 0; i < 10; i++) paths.push(path.join(dir, `discord-ipc-${i}`));
    return paths;
  }

  connect(clientId) {
    if (this.clientId !== clientId) {
      this.disconnect();
      this.clientId = clientId;
    }
    if (this.socket || this.connecting || !clientId) return;
    this.connecting = true;
    const paths = this.ipcPaths();
    const tryNext = (index) => {
      if (index >= paths.length) {
        this.connecting = false;
        this.reportStatus(false, "Discord is not running");
        return;
      }
      const socket = net.connect(paths[index]);
      let settled = false;
      socket.once("connect", () => {
        settled = true;
        this.socket = socket;
        this.connecting = false;
        this.send({ v: 1, client_id: clientId }, 0);
        this.send({ cmd: "SET_ACTIVITY", args: { pid: process.pid, activity: null }, nonce: `${Date.now()}` }, 1);
      });
      socket.on("data", (chunk) => this.onData(chunk));
      const fail = () => {
        if (settled) return;
        settled = true;
        socket.destroy();
        tryNext(index + 1);
      };
      socket.once("error", fail);
      socket.once("close", () => {
        if (this.socket === socket) {
          this.socket = null;
          this.ready = false;
          this.lastActivity = "";
          this.reportStatus(false, "Discord connection closed");
        }
      });
      setTimeout(() => {
        if (!this.socket && this.connecting) {
          if (!settled) fail();
        }
      }, 1500);
    };
    tryNext(0);
  }

  onData(chunk) {
    this.buffer = Buffer.concat([this.buffer ? this.buffer : Buffer.alloc(0), chunk]);
    while (this.buffer.length >= 8) {
      const opcode = this.buffer.readInt32LE(0);
      const length = this.buffer.readInt32LE(4);
      if (this.buffer.length < 8 + length) return;
      const payloadText = this.buffer.subarray(8, 8 + length).toString("utf8");
      this.buffer = this.buffer.subarray(8 + length);
      let payload = {};
      try {
        payload = JSON.parse(payloadText);
      } catch {
        /* ignore malformed */
      }
      if (opcode === 3) {
        this.reportStatus(false, payload.message || "Discord rejected the activity");
      } else if (opcode === 1 && payload.evt === "READY") {
        this.ready = true;
        this.lastActivity = "";
        this.reportStatus(true, null);
      } else if (opcode === 1 && payload.evt === "ERROR") {
        this.reportStatus(false, (payload.data && payload.data.message) || "Discord error");
      }
    }
  }

  send(payload, opcode) {
    if (!this.socket || this.socket.destroyed) return;
    const json = Buffer.from(JSON.stringify(payload), "utf8");
    const header = Buffer.alloc(8);
    header.writeInt32LE(opcode, 0);
    header.writeInt32LE(json.length, 4);
    try {
      this.socket.write(Buffer.concat([header, json]));
    } catch {
      /* socket closed between checks */
    }
  }

  setActivity(presence) {
    if (!this.ready) return;
    const signature = JSON.stringify([
      presence.details,
      presence.state,
      presence.playing,
      presence.startedAt,
      presence.endsAt,
      presence.cover,
      presence.siteUrl,
    ]);
    if (signature === this.lastActivity) return;
    this.lastActivity = signature;
    // Discord IPC timestamps use Unix seconds. start + end shows the remaining time.
    const started = presence.startedAt ? Math.floor(Number(presence.startedAt) / 1000) : 0;
    const ends = presence.endsAt ? Math.floor(Number(presence.endsAt) / 1000) : 0;
    const timestamps = started ? (ends > started ? { start: started, end: ends } : { start: started }) : undefined;
    const cover = typeof presence.cover === "string" && /^https?:\/\//i.test(presence.cover) ? presence.cover.slice(0, 300) : "";
    const siteUrl = typeof presence.siteUrl === "string" && /^https?:\/\//i.test(presence.siteUrl) ? presence.siteUrl.slice(0, 200) : "";
    const activity = presence.playing
      ? {
          details: presence.details || "Listening on CARTIFM",
          state: presence.state || undefined,
          timestamps,
          assets: cover ? { large_image: cover, large_text: presence.state || presence.details || "CARTIFM" } : undefined,
          buttons: siteUrl ? [{ label: "Listen on CARTIFM", url: siteUrl }] : undefined,
          instance: false,
          type: 2,
        }
      : null;
    this.send({ cmd: "SET_ACTIVITY", args: { pid: process.pid, activity }, nonce: `${Date.now()}` }, 1);
  }

  disconnect() {
    if (this.socket) {
      try {
        this.socket.destroy();
      } catch {
        /* ignore */
      }
    }
    this.socket = null;
    this.buffer = null;
    this.ready = false;
    this.connecting = false;
    this.lastActivity = "";
  }

  reportStatus(connected, error) {
    if (!localUrl) return;
    if (this._lastConnected === connected && this._lastError === error && Date.now() - (this._reportedAt || 0) < 20000) return;
    this._lastConnected = connected;
    this._lastError = error;
    this._reportedAt = Date.now();
    fetch(`${localUrl}/api/desktop/presence`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ connected, error }),
      signal: AbortSignal.timeout(2000),
    }).catch(() => undefined);
  }
}

const rpc = new DiscordRpc();

async function pollPresence() {
  if (!localUrl) return;
  try {
    const res = await fetch(`${localUrl}/api/desktop/presence`, { signal: AbortSignal.timeout(2000) });
    if (!res.ok) return;
    const presence = await res.json();
    const clientId = String(presence.clientId || process.env.DISCORD_CLIENT_ID || "1586857258476765287").replace(/[^0-9]/g, "");
    if (!presence.enabled || !clientId) {
      if (rpc.ready) rpc.setActivity({ playing: false });
      rpc.disconnect();
      rpc.clientId = null;
      return;
    }
    if (!rpc.socket && !rpc.connecting) rpc.connect(clientId);
    if (rpc.ready) rpc.setActivity(presence);
  } catch {
    /* server not ready yet */
  }
}

/* ------------------------------- window --------------------------------- */

async function start() {
  const root = appRoot();
  const port = await freePort(3111);
  localUrl = `http://127.0.0.1:${port}`;
  const url = localUrl;

  // The packaged app uses the Next standalone entry (server.js). The custom
  // server.mjs needs the source app folder, so it only works in development.
  const serverEntry = fs.existsSync(path.join(root, "server.js")) ? "server.js" : "server.mjs";
  serverProcess = spawn(process.execPath, [path.join(root, serverEntry)], {
    cwd: root,
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: "1",
      NODE_ENV: "production",
      PORT: String(port),
      HOSTNAME: "127.0.0.1",
      DATABASE_PATH: prepareDatabase(),
    },
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
  });

  serverProcess.stdout.on("data", (data) => console.log("[server]", String(data).trim()));
  serverProcess.stderr.on("data", (data) => console.error("[server]", String(data).trim()));

  const ready = await waitForServer(url);
  if (!ready) {
    dialog.showErrorBox("CARTIFM", "The local server did not start. Close the app and open it again.");
    app.quit();
    return;
  }

  mainWindow = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 960,
    minHeight: 640,
    backgroundColor: "#08080a",
    title: "CARTIFM",
    icon: appIcon(),
    autoHideMenuBar: true,
    // No title bar: the app draws its own header and keeps the window buttons as an overlay.
    ...(process.platform === "darwin"
      ? { titleBarStyle: "hiddenInset" }
      : {
          titleBarStyle: "hidden",
          titleBarOverlay: { color: "#08080a", symbolColor: "#ecebe6", height: 36 },
        }),
    webPreferences: { contextIsolation: true, nodeIntegration: false },
  });

  mainWindow.loadURL(url);
  mainWindow.webContents.setWindowOpenHandler(({ url: target }) => {
    void shell.openExternal(target);
    return { action: "deny" };
  });

  setInterval(pollPresence, 2500);
  void pollPresence();
}

app.on("window-all-closed", () => {
  rpc.disconnect();
  if (serverProcess) serverProcess.kill();
  if (process.platform !== "darwin") app.quit();
});

app.on("before-quit", () => {
  rpc.disconnect();
  if (serverProcess) serverProcess.kill();
});

app.whenReady().then(start);
