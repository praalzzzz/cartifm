const { app, BrowserWindow, shell, dialog } = require("electron");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const net = require("node:net");
const path = require("node:path");

/**
 * Desktop wrapper. It starts the CARTIFM server inside the app folder and
 * opens it in a window. The database lives in the user data folder so the
 * installed app keeps its own copy.
 */

let serverProcess = null;
let mainWindow = null;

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

async function start() {
  const root = appRoot();
  const port = await freePort(3111);
  const url = `http://127.0.0.1:${port}`;

  serverProcess = spawn(process.execPath, [path.join(root, "server.mjs")], {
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
    autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, nodeIntegration: false },
  });

  mainWindow.loadURL(url);
  mainWindow.webContents.setWindowOpenHandler(({ url: target }) => {
    void shell.openExternal(target);
    return { action: "deny" };
  });
}

app.on("window-all-closed", () => {
  if (serverProcess) serverProcess.kill();
  if (process.platform !== "darwin") app.quit();
});

app.on("before-quit", () => {
  if (serverProcess) serverProcess.kill();
});

app.whenReady().then(start);
