import API from "../api/api";

// Offline queue module: stores session metadata and screenshots locally when
// the app is offline, then uploads them when network connectivity is restored.
const STORAGE_KEY = "employee-tracker-offline-queue";

function getBrowserQueue() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{"sessions":[]}');
  } catch {
    return { sessions: [] };
  }
}

// Persist the offline queue in browser localStorage when Electron APIs are unavailable.

function setBrowserQueue(queue) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(queue));
}

function normalizeSession(session) {
  return {
    localId: session.localId,
    serverId: session.serverId ?? null,
    startedAt: session.startedAt,
    endedAt: session.endedAt ?? null,
    status: session.status ?? "running",
    screenshots: session.screenshots ?? [],
  };
}

function uint8ArrayToBase64(uint8Array) {
  const CHUNK_SIZE = 0x8000;
  let result = "";
  for (let i = 0; i < uint8Array.length; i += CHUNK_SIZE) {
    const chunk = uint8Array.subarray(i, i + CHUNK_SIZE);
    result += String.fromCharCode(...chunk);
  }
  return btoa(result);
}

function base64ToUint8Array(base64) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function safeFilenamePart(value) {
  return String(value).replace(/[^a-zA-Z0-9._-]/g, "_");
}

function formatScreenshotTimestamp(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return safeFilenamePart(value);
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

export function makeLocalSessionId() {
  return `LOCAL-${Date.now()}`;
}

export async function saveOfflineSession(session) {
  const normalized = normalizeSession(session);

  if (window.electronAPI?.saveOfflineSession) {
    await window.electronAPI.saveOfflineSession(normalized);
    return normalized;
  }

  const queue = getBrowserQueue();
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

  setBrowserQueue(queue);
  return normalized;
}

export async function updateOfflineSession(localId, updates) {
  if (window.electronAPI?.updateOfflineSession) {
    await window.electronAPI.updateOfflineSession(localId, updates);
    return;
  }

  const queue = getBrowserQueue();
  const session = queue.sessions.find((item) => item.localId === localId);
  if (session) {
    Object.assign(session, updates);
    setBrowserQueue(queue);
  }
}

export async function saveOfflineScreenshot({
  localId,
  serverId = null,
  imageArray,
  capturedAt,
}) {
  // Store screenshot metadata for offline sessions. Desktop mode writes files to
  // the userData folder, while browser mode keeps data in localStorage.
  const timestamp = formatScreenshotTimestamp(capturedAt || new Date());
  const fileName = `screenshot_${timestamp}_${safeFilenamePart(localId)}.png`;

  if (window.electronAPI?.saveOfflineScreenshot) {
    return window.electronAPI.saveOfflineScreenshot({
      localId,
      serverId,
      imageArray,
      capturedAt,
      fileName,
    });
  }

  const queue = getBrowserQueue();
  let session = queue.sessions.find((item) => item.localId === localId);

  if (!session) {
    session = normalizeSession({
      localId,
      serverId,
      startedAt: capturedAt,
    });
    queue.sessions.push(session);
  }

  if (!imageArray) {
    throw new Error("Offline screenshot capture requires image data.");
  }

  const base64 = uint8ArrayToBase64(new Uint8Array(imageArray));
  // Insert new screenshots at the start so newest appear first in listings
  // and will be uploaded earlier when syncing (reverse-chronological).
  session.screenshots.unshift({
    id: `${localId}-${capturedAt}`,
    capturedAt,
    storedLocally: true,
    fileName,
    base64,
  });
  setBrowserQueue(queue);

  return { stored: true };
}

export async function getOfflineQueue() {
  if (window.electronAPI?.getOfflineQueue) {
    return window.electronAPI.getOfflineQueue();
  }

  return getBrowserQueue();
}

export async function clearOfflineQueue() {
  if (window.electronAPI?.clearOfflineQueue) {
    await window.electronAPI.clearOfflineQueue();
  }

  localStorage.removeItem(STORAGE_KEY);
}

export async function markOfflineSessionSynced(localId) {
  if (window.electronAPI?.markOfflineSessionSynced) {
    await window.electronAPI.markOfflineSessionSynced(localId);
    return;
  }

  const queue = getBrowserQueue();
  queue.sessions = queue.sessions.filter((item) => item.localId !== localId);
  setBrowserQueue(queue);
}

async function uploadQueuedScreenshot(sessionId, screenshot) {
  const formData = new FormData();
  formData.append("session_id", sessionId);

  // Read locally stored screenshot bytes from desktop storage or browser cache
  // so we can upload the same file content that was captured while offline.
  let blob;
  if (window.electronAPI?.readOfflineScreenshot && screenshot.filePath) {
    const imageArray = await window.electronAPI.readOfflineScreenshot(
      screenshot.filePath,
    );
    blob = new Blob([new Uint8Array(imageArray)], {
      type: "image/png",
    });
  } else if (screenshot.base64) {
    const bytes = base64ToUint8Array(screenshot.base64);
    blob = new Blob([bytes], { type: "image/png" });
  } else {
    throw new Error("Offline screenshot missing binary data.");
  }

  formData.append("image", blob, screenshot.fileName || "screenshot.png");
  formData.append("captured_at", screenshot.capturedAt);

  await API.post("/screenshots/upload", formData, {
    headers: {
      "Content-Type": "multipart/form-data",
    },
  });
}

export async function syncOfflineQueue(onProgress) {
  // When online, iterate the offline queue and replay local session events to
  // the backend in the correct order, including screenshots and stop events.
  //
  // Note: this function is invoked by the main app only after network
  // connectivity is restored, so it does not run on a fixed interval.
  const queue = await getOfflineQueue();
  const sessions = queue.sessions ?? [];
  let syncedCount = 0;
  const syncedSessions = [];

  if (onProgress && sessions.length === 0) {
    onProgress({ current: 0, total: 0, message: "Nothing to sync." });
  }

  for (const session of sessions) {
    let serverId = session.serverId;

    if (!serverId) {
      const response = await API.post("/tracking/sessions");
      serverId = response.data.session_id;
      await updateOfflineSession(session.localId, { serverId });
    }

    // Upload screenshots in reverse-chronological order so the newest files
    // appear first in the uploads listing on the backend/storage.
    const screenshots = [...(session.screenshots ?? [])].sort((a, b) =>
      String(b.capturedAt).localeCompare(String(a.capturedAt)),
    );

    for (const screenshot of screenshots) {
      await uploadQueuedScreenshot(serverId, screenshot);
    }

    if (session.endedAt || session.status === "completed") {
      await API.post(`/tracking/sessions/${serverId}/close`, {
        elapsed_seconds: session.elapsedSeconds || 0,
        end_time: session.endedAt,
      });
    }

    await markOfflineSessionSynced(session.localId);
    syncedSessions.push({ localId: session.localId, serverId });
    syncedCount += 1;

    if (onProgress) {
      onProgress({
        current: syncedCount,
        total: sessions.length,
        message: `Syncing ${syncedCount}/${sessions.length} sessions...`,
      });
    }
  }

  return { syncedCount, syncedSessions };
}
