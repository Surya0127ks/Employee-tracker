import path from "path";
import fs from "fs/promises";

import { fileURLToPath } from "url";
import { createRequire } from "module";

import { spawn } from "child_process";
import { Buffer } from "buffer";
import { createServer } from "http";
import { readFileSync, existsSync } from "fs";

import screenshot from "screenshot-desktop";

// Import ServiceManager for session management
import ServiceManager from "./services/ServiceManager.js";

// Store the current username for folder-based organization
let currentUsername = null;

const require = createRequire(import.meta.url);
const { app, BrowserWindow, ipcMain, Notification } = require("electron");

const __filename = fileURLToPath(import.meta.url);

const __dirname = path.dirname(__filename);

for (const stream of [process.stdout, process.stderr]) {
  stream.on("error", (error) => {
    if (error.code !== "EPIPE") {
      throw error;
    }
  });
}

const DEV_SERVER_URL = "http://127.0.0.1:5173";
const API_SERVER_URL = "http://127.0.0.1:8010";
const DEV_SERVER_TIMEOUT = 20000;
const DEV_SERVER_POLL = 300;

let win;
let viteProcess;
let apiProcess;
let serviceManager;
let backendExeProcess;
let overlayWindow = null;
let overlayMessage = null;

function getOverlayBounds(parentBounds) {
  const width = 560;
  const height = 176;
  return {
    x: parentBounds.x + Math.round((parentBounds.width - width) / 2),
    y: parentBounds.y + Math.round((parentBounds.height - height) / 2),
    width,
    height,
  };
}

function positionOverlayWindow() {
  if (!overlayWindow || overlayWindow.isDestroyed()) return;
  const parentBounds =
    win && !win.isDestroyed()
      ? win.getBounds()
      : require("electron").screen.getPrimaryDisplay().workArea;
  const bounds = getOverlayBounds(parentBounds);
  overlayWindow.setBounds(bounds, false);
  overlayWindow.setSize(bounds.width, bounds.height, false);
  overlayWindow.setPosition(bounds.x, bounds.y, false);
}

function showOverlayWindow() {
  try {
    if (win && !win.isDestroyed()) {
      try {
        win.setAlwaysOnTop(false);
      } catch (e) {
        console.warn(
          "Failed to reset main window always-on-top before overlay",
          e,
        );
      }
    }

    if (overlayWindow && !overlayWindow.isDestroyed()) {
      // Update existing overlay
      try {
        overlayWindow.webContents.send("overlay:update", overlayMessage);
        positionOverlayWindow();
        overlayWindow.show();
        overlayWindow.setAlwaysOnTop(true, "pop-up-menu");
        overlayWindow.moveTop(); // Force to top of Z-order on Windows
      } catch (e) {
        console.warn("Failed to update existing overlay", e);
      }
      return;
    }

    overlayWindow = new BrowserWindow({
      width: 560,
      height: 176,
      frame: false,
      // Use transparent window so the overlay HTML controls the visual chrome
      transparent: true,
      backgroundColor: "#00000000",
      hasShadow: true,
      alwaysOnTop: true,
      skipTaskbar: true,
      resizable: false,
      movable: true,
      show: false,
      webPreferences: {
        preload: path.join(__dirname, "preload.cjs"),
        contextIsolation: true,
        nodeIntegration: false,
      },
    });

    positionOverlayWindow();

    // Always-on-top set at creation + re-assert after
    overlayWindow.setAlwaysOnTop(true, "pop-up-menu");
    overlayWindow.setVisibleOnAllWorkspaces(true, {
      visibleOnFullScreen: true,
    });
    overlayWindow.moveTop();

    const overlayPath = path.join(__dirname, "overlay.html");
    overlayWindow
      .loadFile(overlayPath)
      .catch((e) => console.warn("Failed to load overlay", e));

    overlayWindow.webContents.once("did-finish-load", () => {
      try {
        overlayWindow.webContents.send("overlay:init", overlayMessage);
        positionOverlayWindow();
        overlayWindow.show();
        overlayWindow.focus();
        overlayWindow.setAlwaysOnTop(true, "pop-up-menu");
        overlayWindow.moveTop();
      } catch (e) {
        console.warn("Failed to send overlay:init", e);
      }
    });

    // Also dismiss overlay if user clicks outside it or presses Escape
    overlayWindow.on("blur", () => {
      // Don't close on blur - user might have just clicked another window
    });

    overlayWindow.once("closed", () => {
      overlayWindow = null;
    });
  } catch (e) {
    console.warn("Failed to create overlay window", e);
  }
}

function updateOverlayWindow() {
  try {
    if (overlayWindow && !overlayWindow.isDestroyed()) {
      try {
        overlayWindow.webContents.send("overlay:update", overlayMessage);
        positionOverlayWindow();
        overlayWindow.show();
        overlayWindow.setAlwaysOnTop(true, "pop-up-menu");
        overlayWindow.moveTop();
      } catch (e) {
        console.warn("Failed to update overlay", e);
      }
    }
  } catch (e) {
    console.warn("Failed to update overlay window", e);
  }
}

function sendToRenderer(channel, payload) {
  if (win && !win.isDestroyed()) {
    try {
      console.log(`Main -> renderer: sending ${channel}`, payload);
    } catch(e){/* ignore */}
    win.webContents.send(channel, payload);
  }

  // Handle overlay windows for offline/online events (Bug 1 fix)
  try {
    if (channel === "offline-mode-activated") {
      // Skip overlay if user has already chosen to continue offline
      // This prevents NetworkMonitorService from re-showing the overlay on next poll
      if (serviceManager?.userChoseContinueOffline) {
        console.log(
          "sendToRenderer: Skipping overlay - user chose to continue offline",
        );
        return;
      }
      overlayMessage = {
        title: "Connection interrupted",
        body:
          (payload && payload.message) ||
          "Network disconnected. Tracking is paused until you continue.",
        showContinue: true,
        buttonText: "Continue Offline",
        type: "warning",
      };
      showOverlayWindow();
    } else if (channel === "online-mode-activated") {
      overlayMessage = {
        title: "Connection restored",
        body:
          (payload && payload.message) ||
          "Network restored. Offline data is syncing now.",
        showContinue: false,
        buttonText: "OK",
        type: "success",
      };
      updateOverlayWindow();

      // Auto-close the overlay after a brief delay so user can read the message
      setTimeout(() => {
        try {
          if (overlayWindow && !overlayWindow.isDestroyed()) {
            overlayWindow.close();
            overlayWindow = null;
          }
          if (win && !win.isDestroyed()) {
            win.setAlwaysOnTop(false);
          }
        } catch (e) {
          console.warn("Failed to auto-close overlay on online", e);
        }
      }, 2500);
    }
  } catch (e) {
    console.warn("Failed to handle overlay event in sendToRenderer", e);
  }
}

function getOfflineDataDir() {
  // In a packaged build we cannot write to the asar archive.
  // Use the user's app data folder instead so offline data persists.
  let baseDir;
  if (app.isPackaged) {
    baseDir = path.join(app.getPath("userData"), "offline-uploads");
  } else {
    baseDir = path.join(__dirname, "..", "offline-uploads");
  }
  if (currentUsername) {
    const safeName = String(currentUsername).replace(/[^a-zA-Z0-9._-]/g, "_");
    return path.join(baseDir, safeName);
  }
  return baseDir;
}

function setCurrentUsername(name) {
  currentUsername = name;
}

// Path to the JSON queue that tracks sessions and screenshots saved while offline.
function getOfflineQueuePath() {
  return path.join(getOfflineDataDir(), "queue.json");
}

async function ensureOfflineDataDir() {
  await fs.mkdir(getOfflineDataDir(), { recursive: true });
}

async function readOfflineQueue() {
  await ensureOfflineDataDir();

  // Read the offline session queue from disk. If the file does not exist,
  // start with an empty queue so the renderer can safely continue.
  try {
    const content = await fs.readFile(getOfflineQueuePath(), "utf8");
    return JSON.parse(content);
  } catch {
    return { sessions: [] };
  }
}

async function writeOfflineQueue(queue) {
  await ensureOfflineDataDir();
  await fs.writeFile(
    getOfflineQueuePath(),
    JSON.stringify({ sessions: queue.sessions ?? [] }, null, 2),
  );
}

async function saveOfflineSessionData(session) {
  const queue = await readOfflineQueue();
  const normalized = normalizeOfflineSession(session);
  const index = queue.sessions.findIndex(
    (item) => item.localId === normalized.localId,
  );

  if (index >= 0) {
    queue.sessions[index] = {
      ...queue.sessions[index],
      ...normalized,
      screenshots: queue.sessions[index].screenshots ?? [],
    };
  } else {
    queue.sessions.push(normalized);
  }

  await writeOfflineQueue(queue);
  return normalized;
}

async function updateOfflineSessionData(localId, updates) {
  const queue = await readOfflineQueue();
  const session = queue.sessions.find((item) => item.localId === localId);

  if (session) {
    Object.assign(session, updates);
    await writeOfflineQueue(queue);
  }

  return session ?? null;
}

async function markOfflineSessionSyncedData(localId) {
  const queue = await readOfflineQueue();
  queue.sessions = queue.sessions.filter((item) => item.localId !== localId);
  await writeOfflineQueue(queue);

  const sessionDir = path.join(getOfflineDataDir(), safeSegment(localId));
  await fs.rm(sessionDir, { recursive: true, force: true });

  return { synced: true };
}

async function readOfflineScreenshotFile(filePath) {
  const offlineRoot = path.resolve(getOfflineDataDir());
  const resolvedPath = path.resolve(filePath);

  if (!resolvedPath.startsWith(offlineRoot)) {
    throw new Error("Refusing to read outside offline data folder.");
  }

  const image = await fs.readFile(resolvedPath);
  return Array.from(image);
}

async function saveOfflineScreenshotData(payload) {
  const queue = await readOfflineQueue();
  const localId = payload.localId;
  const capturedAt = payload.capturedAt || new Date().toISOString();
  const safeLocalId = safeSegment(localId);
  const safeTimestamp = formatScreenshotTimestamp(capturedAt);
  const fileName = `screenshot_${safeTimestamp}_${safeLocalId}.png`;
  const screenshotsDir = path.join(getOfflineDataDir(), safeLocalId);
  const filePath = path.join(screenshotsDir, fileName);

  await fs.mkdir(screenshotsDir, { recursive: true });
  await fs.writeFile(filePath, Buffer.from(payload.imageArray));
  console.log(`save-offline-screenshot: wrote ${filePath}`);

  let session = queue.sessions.find((item) => item.localId === localId);
  if (!session) {
    session = normalizeOfflineSession({
      localId,
      serverId: payload.serverId,
      startedAt: capturedAt,
    });
    queue.sessions.push(session);
  }

  if (payload.serverId && !session.serverId) {
    session.serverId = payload.serverId;
  }

  session.screenshots = session.screenshots ?? [];
  session.screenshots.push({
    id: `${safeLocalId}-${safeTimestamp}`,
    capturedAt,
    fileName,
    filePath,
  });

  await writeOfflineQueue(queue);
  return {
    stored: true,
    filePath,
  };
}

async function takeScreenshotRaw() {
  const img = await screenshot({ format: "png" });
  return Array.from(img);
}

function safeSegment(value) {
  return String(value).replace(/[^a-zA-Z0-9._-]/g, "_");
}

function formatScreenshotTimestamp(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return safeSegment(value);
  }

  const parts = [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
    String(date.getHours()).padStart(2, "0"),
    String(date.getMinutes()).padStart(2, "0"),
    String(date.getSeconds()).padStart(2, "0"),
  ];

  return `${parts[0]}-${parts[1]}-${parts[2]}_${parts[3]}-${parts[4]}-${parts[5]}`;
}

function normalizeOfflineSession(session) {
  // Keep a consistent offline session object shape between browser and desktop.
  return {
    localId: session.localId,
    serverId: session.serverId ?? null,
    startedAt: session.startedAt,
    endedAt: session.endedAt ?? null,
    status: session.status ?? "running",
    screenshots: session.screenshots ?? [],
  };
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForDevServer(url, timeout = DEV_SERVER_TIMEOUT) {
  const httpModule = url.startsWith("https")
    ? await import("https")
    : await import("http");
  const start = Date.now();

  while (Date.now() - start < timeout) {
    try {
      await new Promise((resolve, reject) => {
        const req = httpModule.request(url, { method: "GET" }, (res) => {
          res.destroy();
          if (res.statusCode >= 200 && res.statusCode < 500) {
            resolve(true);
          } else {
            reject(new Error("Not ready"));
          }
        });
        req.on("error", reject);
        req.end();
      });
      return true;
    } catch {
      await delay(DEV_SERVER_POLL);
    }
  }

  return false;
}

/**
 * Returns the path to the backend executable depending on whether the app
 * is packaged (production) or running in development mode.
 */
function getBackendExePath() {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, "backend", "backend.exe");
  }
  const backendDir = path.resolve(__dirname, "..", "..", "backend");
  return path.join(backendDir, "venv", "Scripts", "python.exe");
}

async function startApiServer() {
  if (apiProcess) {
    return apiProcess;
  }

  if (app.isPackaged) {
    // ── PRODUCTION MODE ──────────────────────────────────────────────
    const exePath = getBackendExePath();
    console.log(`Starting packaged backend: ${exePath}`);
    try {
      await fs.access(exePath);
    } catch {
      console.error(`Backend executable not found at ${exePath}`);
      return null;
    }
    const proc = spawn(exePath, [], {
      cwd: path.dirname(exePath),
      shell: false,
      stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env },
    });
    proc.stdout.on("data", (chunk) =>
      process.stdout.write(`[backend] ${chunk}`),
    );
    proc.stderr.on("data", (chunk) =>
      process.stderr.write(`[backend] ${chunk}`),
    );
    proc.on("exit", (code) => {
      backendExeProcess = null;
      apiProcess = null;
      console.log(`Backend process exited with code ${code}`);
    });
    backendExeProcess = proc;
    apiProcess = proc;
    return apiProcess;
  }

  // ── DEVELOPMENT MODE ───────────────────────────────────────────────
  const backendDir = path.resolve(__dirname, "..", "..", "backend");
  const pythonPath = path.join(backendDir, "venv", "Scripts", "python.exe");

  if (await waitForDevServer(API_SERVER_URL, 1000)) {
    console.log("API server already running at", API_SERVER_URL);
    return null;
  }

  const proc = spawn(
    pythonPath,
    ["-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", "8010"],
    {
      cwd: backendDir,
      shell: false,
      stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env },
    },
  );

  proc.stdout.on("data", (chunk) => process.stdout.write(chunk));
  proc.stderr.on("data", (chunk) => process.stderr.write(chunk));
  proc.on("exit", (code) => {
    apiProcess = null;
    console.log(`API process exited with code ${code}`);
  });

  apiProcess = proc;
  return apiProcess;
}

function parseViteUrl(text) {
  const esc = String.fromCharCode(27);
  const clean = text
    .toString("utf8")
    .replace(new RegExp(`${esc}\\[[0-9;]*m`, "g"), "");
  const match = clean.match(/(https?:\/\/(?:127\.0\.0\.1|localhost):\d+)/i);
  return match ? match[1] : null;
}

function startVite() {
  if (viteProcess) {
    return viteProcess;
  }

  let resolveUrl;
  let rejectUrl;

  const urlPromise = new Promise((resolve, reject) => {
    resolveUrl = resolve;
    rejectUrl = reject;
  });

  const proc = spawn("npm", ["run", "dev"], {
    cwd: path.join(__dirname, ".."),
    shell: true,
    stdio: ["ignore", "pipe", "pipe"],
    env: { ...process.env },
  });

  let urlResolved = false;

  proc.stdout.on("data", (chunk) => {
    process.stdout.write(chunk);
    if (!urlResolved) {
      const url = parseViteUrl(chunk);
      if (url) {
        urlResolved = true;
        resolveUrl(url);
      }
    }
  });

  proc.stderr.on("data", (chunk) => {
    process.stderr.write(chunk);
    if (!urlResolved) {
      const url = parseViteUrl(chunk);
      if (url) {
        urlResolved = true;
        resolveUrl(url);
      }
    }
  });

  proc.on("exit", (code) => {
    if (!urlResolved) {
      rejectUrl(new Error(`Vite exited before serving (${code})`));
    }
    viteProcess = null;
    console.log(`Vite process exited with code ${code}`);
  });

  viteProcess = { proc, urlPromise };
  return viteProcess;
}

async function createWindow() {
  startApiServer();
  await waitForDevServer(API_SERVER_URL, 12000);

  win = new BrowserWindow({
    width: 960,
    height: 640,
    minWidth: 560,
    minHeight: 520,
    useContentSize: true,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      webSecurity: false,
    },
  });

  if (process.env.OPEN_DEVTOOLS === "true") {
    win.webContents.openDevTools({ mode: "detach" });
  }

  if (!app.isPackaged) {
    const vite = startVite();
    let serverUrl = DEV_SERVER_URL;

    try {
      serverUrl = await Promise.race([
        vite.urlPromise,
        delay(DEV_SERVER_TIMEOUT).then(() => {
          throw new Error("Vite did not report a startup URL in time.");
        }),
      ]);
    } catch (error) {
      console.warn(error.message);
      const ready = await waitForDevServer(DEV_SERVER_URL);
      if (!ready) {
        console.error(
          `Unable to connect to Vite dev server at ${DEV_SERVER_URL}`,
        );
        const indexPath = path.join(__dirname, "..", "dist", "index.html");
        await win.loadFile(indexPath);
        return;
      }
    }

    await win.loadURL(serverUrl);
    return;
  }

  // ── PRODUCTION MODE ───────────────────────────────────────────────
  let indexPath;
  try {
    indexPath = path.join(__dirname, "..", "dist", "index.html");
    await fs.access(indexPath);
  } catch {
    indexPath = path.join(
      process.resourcesPath,
      "app.asar",
      "dist",
      "index.html",
    );
  }
  console.log(`Loading production index: ${indexPath}`);
  await win.loadURL(`file://${indexPath}`);
  
}

app.whenReady().then(async () => {
  await ensureOfflineDataDir();
  await initServiceManager();
  await createWindow();
});

app.on("before-quit", () => {
  if (viteProcess?.proc) {
    viteProcess.proc.kill();
  }

  if (apiProcess) {
    apiProcess.kill();
  }

  if (backendExeProcess) {
    backendExeProcess.kill();
  }

  if (serviceManager) {
    serviceManager.stopAll();
  }
});

// SCREENSHOT AND OFFLINE STORAGE IPC HANDLERS
//
// The renderer uses these IPC endpoints to capture screenshots, notify the user,
// save offline sessions/screenshots, and read offline files back for sync.

ipcMain.handle("take-screenshot", async () => {
  try {
    const img = await screenshot({
      format: "png",
    });
    return Array.from(img);
  } catch (error) {
    console.error(error);
    return null;
  }
});

ipcMain.handle("notify", async (_event, { title, body }) => {
  try {
    const notification = new Notification({
      title,
      body,
      urgency: "critical",
    });
    notification.show();
  } catch (error) {
    console.error("Notification failed", error);
  }
});

ipcMain.handle("set-always-on-top", async (_event, enabled) => {
  if (win) {
    win.setAlwaysOnTop(!!enabled, "pop-up-menu");
  }
});

ipcMain.handle("save-offline-session", async (_event, session) => {
  const queue = await readOfflineQueue();
  const normalized = normalizeOfflineSession(session);
  const index = queue.sessions.findIndex(
    (item) => item.localId === normalized.localId,
  );

  if (index >= 0) {
    queue.sessions[index] = {
      ...queue.sessions[index],
      ...normalized,
      screenshots: queue.sessions[index].screenshots ?? [],
    };
  } else {
    queue.sessions.push(normalized);
  }

  await writeOfflineQueue(queue);
  return normalized;
});

ipcMain.handle("update-offline-session", async (_event, localId, updates) => {
  const queue = await readOfflineQueue();
  const session = queue.sessions.find((item) => item.localId === localId);

  if (session) {
    Object.assign(session, updates);
    await writeOfflineQueue(queue);
  }

  return session ?? null;
});

ipcMain.handle("save-offline-screenshot", async (_event, payload) => {
  const queue = await readOfflineQueue();
  const localId = payload.localId;
  const capturedAt = payload.capturedAt || new Date().toISOString();
  const safeLocalId = safeSegment(localId);
  const safeTimestamp = formatScreenshotTimestamp(capturedAt);
  const fileName = `screenshot_${safeTimestamp}_${safeLocalId}.png`;
  const screenshotsDir = path.join(getOfflineDataDir(), safeLocalId);
  const filePath = path.join(screenshotsDir, fileName);

  await fs.mkdir(screenshotsDir, { recursive: true });
  await fs.writeFile(filePath, Buffer.from(payload.imageArray));

  let session = queue.sessions.find((item) => item.localId === localId);
  if (!session) {
    session = normalizeOfflineSession({
      localId,
      serverId: payload.serverId,
      startedAt: capturedAt,
    });
    queue.sessions.push(session);
  }

  if (payload.serverId && !session.serverId) {
    session.serverId = payload.serverId;
  }

  session.screenshots = session.screenshots ?? [];
  session.screenshots.push({
    id: `${safeLocalId}-${safeTimestamp}`,
    capturedAt,
    fileName,
    filePath,
  });

  await writeOfflineQueue(queue);

  return {
    stored: true,
    filePath,
  };
});

ipcMain.handle("get-offline-queue", async () => readOfflineQueue());

ipcMain.handle("clear-offline-queue", async () => {
  await fs.rm(getOfflineDataDir(), { recursive: true, force: true });
  await writeOfflineQueue({ sessions: [] });
  return { cleared: true };
});

ipcMain.handle("read-offline-screenshot", async (_event, filePath) => {
  const offlineRoot = path.resolve(getOfflineDataDir());
  const resolvedPath = path.resolve(filePath);

  if (!resolvedPath.startsWith(offlineRoot)) {
    throw new Error("Refusing to read outside offline data folder.");
  }

  const image = await fs.readFile(resolvedPath);
  return Array.from(image);
});

ipcMain.handle("mark-offline-session-synced", async (_event, localId) => {
  const queue = await readOfflineQueue();
  queue.sessions = queue.sessions.filter((item) => item.localId !== localId);
  await writeOfflineQueue(queue);

  const sessionDir = path.join(getOfflineDataDir(), safeSegment(localId));
  await fs.rm(sessionDir, { recursive: true, force: true });

  return { synced: true };
});

// SERVICE MANAGER IPC HANDLERS
// These handlers expose the ServiceManager to the renderer process for session control

async function initServiceManager() {
  if (!serviceManager) {
    serviceManager = new ServiceManager(ipcMain, API_SERVER_URL, {
      takeScreenshot: takeScreenshotRaw,
      saveOfflineSession: saveOfflineSessionData,
      updateOfflineSession: updateOfflineSessionData,
      saveOfflineScreenshot: saveOfflineScreenshotData,
      getOfflineQueue: readOfflineQueue,
      markOfflineSessionSynced: markOfflineSessionSyncedData,
      readOfflineScreenshot: readOfflineScreenshotFile,
      emitEvent: sendToRenderer,
    });

    // Forward service events to renderer
    ipcMain.on("timer-tick", (elapsed) => {
      if (win) {
        win.webContents.send("timer-tick", elapsed);
      }
    });

    ipcMain.on("milestone-alert", (milestone) => {
      if (win) {
        win.webContents.send("milestone-alert", milestone);
      }
    });

    ipcMain.on("session-complete", () => {
      if (win) {
        win.webContents.send("session-complete");
      }
    });

    ipcMain.on("screenshot-captured", (capture) => {
      if (win) {
        win.webContents.send("screenshot-captured", capture);
      }
    });

    // Note: offline/online overlay UI is handled centrally in sendToRenderer()
    // These ipcMain.on handlers exist only as a fallback for renderer-triggered events.
    ipcMain.on("offline-mode-activated", (_event, payload) => {
      // Forward to renderer if needed (primary path is via sendToRenderer)
      if (win) win.webContents.send("offline-mode-activated", payload);
    });

    ipcMain.on("sync-start", () => {
      if (win) {
        win.webContents.send("sync-start");
      }
    });

    ipcMain.on("sync-progress", (_event, progress) => {
      if (win) {
        win.webContents.send("sync-progress", progress);
      }
    });

    ipcMain.on("sync-complete", (_event, result) => {
      if (win) {
        win.webContents.send("sync-complete", result);
      }
    });

    ipcMain.on("sync-error", (_event, error) => {
      if (win) {
        win.webContents.send("sync-error", error);
      }
    });

    ipcMain.on("online-mode-activated", (_event, payload) => {
      // Forward to renderer if needed (primary path is via sendToRenderer)
      if (win) win.webContents.send("online-mode-activated", payload);
    });

    // Overlay control endpoints
    ipcMain.handle("get-overlay-message", async () => {
      return overlayMessage;
    });

    ipcMain.handle("overlay:show-message", async (_event, message) => {
      try {
        overlayMessage = {
          title: message.title || "Notification",
          body: message.body || "",
          buttonText: message.buttonText || "Continue",
          showContinue:
            typeof message.showContinue === "boolean"
              ? message.showContinue
              : true,
        };
        showOverlayWindow();
      } catch (e) {
        console.warn("Failed to show overlay message", e);
      }
      return { ok: true };
    });

    ipcMain.handle("overlay-continue", async () => {
      try {
        if (serviceManager) {
          await serviceManager.continueOffline();
        }
      } catch (e) {
        console.warn("overlay continue failed", e);
      }
      try {
        if (overlayWindow) {
          overlayWindow.close();
          overlayWindow = null;
        }
      } catch(e){/* ignore */}
      try {
        if (win) win.setAlwaysOnTop(false);
      } catch(e){/* ignore */}
      return { ok: true };
    });
    ipcMain.handle("close-overlay", async () => {
      try {
        if (overlayWindow) {
          overlayWindow.close();
          overlayWindow = null;
        }
      } catch (e) {
        console.warn("close overlay failed", e);
      }
      return { ok: true };
    });
  }

  return serviceManager;
}

ipcMain.handle(
  "service:login",
  async (_event, { userId, sessionId, authToken, userName }) => {
    console.log("Main: service:login called", { userId, sessionId, userName });
    if (userName) {
      setCurrentUsername(userName);
    }
    const manager = await initServiceManager();
    await manager.login(userId, sessionId, authToken);
    console.log("Main: service:login completed for", sessionId);
    return manager.getState();
  },
);

ipcMain.handle("service:logout", async () => {
  if (serviceManager) {
    await serviceManager.logout();
  }
  // Persist a session_data.json snapshot of the offline queue for export
  try {
    const queue = await readOfflineQueue();
    const outPath = path.join(getOfflineDataDir(), "session_data.json");
    await fs.writeFile(outPath, JSON.stringify(queue.sessions ?? [], null, 2));
  } catch (e) {
    console.warn("Failed to write session_data.json", e);
  }

  return { message: "Logged out" };
});

ipcMain.handle("service:ack-milestone", async () => {
  if (serviceManager) {
    // Resume timer and screenshot capture after user acknowledges milestone
    try {
      serviceManager.timerService.resume();
      serviceManager.screenshotService.resume();
    } catch (e) {
      console.warn("Failed to resume after milestone ack", e);
    }
  }

  return { message: "Milestone acknowledged" };
});

ipcMain.handle("service:pause", async () => {
  if (serviceManager) {
    serviceManager.pauseSession();
  }
  return { message: "Session paused" };
});

ipcMain.handle("service:resume", async () => {
  console.log("Main: service:resume called from renderer");
  if (serviceManager) {
    try {
      serviceManager.resumeSession();
      console.log("Main: serviceManager.resumeSession invoked");
    } catch (e) {
      console.warn("Main: serviceManager.resumeSession failed", e);
    }
  }
  return { message: "Session resumed" };
});

// Allow the renderer to immediately notify the main process of network status changes
// This avoids the 30-second polling delay from NetworkMonitorService
ipcMain.handle("network:offline", async () => {
  console.log("Main: Renderer reported network offline");
  if (serviceManager && !serviceManager.isOffline) {
    // Trigger the offline handler immediately
    await serviceManager._handleNetworkOffline();
  }
  return { message: "Offline state acknowledged" };
});

ipcMain.handle("network:online", async () => {
  console.log("Main: Renderer reported network online");
  if (serviceManager && serviceManager.isOffline) {
    await serviceManager._handleNetworkOnline();
  } else if (serviceManager && !serviceManager.isOffline) {
    // Network is already known to be online, just close overlay if it's showing
    try {
      if (overlayWindow && !overlayWindow.isDestroyed()) {
        overlayWindow.close();
        overlayWindow = null;
      }
      if (win) win.setAlwaysOnTop(false);
    } catch (e) {
      console.warn("Failed to close overlay on network online", e);
    }
  }
  return { message: "Online state acknowledged" };
});

ipcMain.handle("service:continue-offline", async () => {
  if (serviceManager) {
    serviceManager.continueOffline();
  }
  // Also close overlay and unset always-on-top (for overlay fallback path)
  try {
    if (overlayWindow && !overlayWindow.isDestroyed()) {
      overlayWindow.close();
      overlayWindow = null;
    }
  } catch (e) {
    console.warn("Failed to close overlay in service:continue-offline", e);
  }
  try {
    if (win) win.setAlwaysOnTop(false);
  } catch(e){/* ignore */}
  return { message: "Continuing" };
});

ipcMain.handle("service:set-online", async () => {
  if (serviceManager) {
    await serviceManager.markOnline();
  }
  return { message: "Network state updated" };
});

ipcMain.handle("service:get-state", async () => {
  if (serviceManager) {
    const state = serviceManager.getState();
    return { ...state, userName: currentUsername };
  }
  return null;
});

ipcMain.handle("service:stop-all", async () => {
  if (serviceManager) {
    serviceManager.stopAll();
    serviceManager = null;
  }
  return { message: "All services stopped" };
});
