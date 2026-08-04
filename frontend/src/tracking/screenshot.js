import API from "../api/api";
import { getNetworkStatus } from "../utils/network";
import { saveOfflineScreenshot } from "./offlineQueue";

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

// Screenshot module: capture desktop screenshots and upload them to the backend.
// If the app is offline or upload fails, the screenshot is stored locally for later sync.
export async function captureAndUpload(sessionId, localSessionId = sessionId) {
  if (!window.electronAPI?.takeScreenshot) {
    console.warn("Screenshot capture unavailable in browser dev mode.");
    return;
  }

  const capturedAt = new Date().toISOString();
  let imageArray = null;

  try {
    imageArray = await window.electronAPI.takeScreenshot();

    if (!imageArray) {
      return;
    }

    const status = await getNetworkStatus({
      apiClient: API,
      requireBackend: false,
      internetOnly: true,
      timeoutMs: 2500,
    });

    console.debug("Screenshot capture network decision", {
      sessionId,
      localSessionId,
      isOnline: status.isOnline,
      backendReachable: status.backendReachable,
      internetReachable: status.internetReachable,
      quality: status.quality,
      latency: status.latency,
    });

    if (!status.isOnline) {
      await saveOfflineScreenshot({
        localId: localSessionId,
        serverId: String(sessionId).startsWith("LOCAL-") ? null : sessionId,
        imageArray,
        capturedAt,
      });
      return;
    }

    const uint8Array = new Uint8Array(imageArray);

    const blob = new Blob([uint8Array], {
      type: "image/png",
    });

    if (String(sessionId).startsWith("LOCAL-")) {
      // When the session is a local offline session, store screenshots locally.
      // This keeps the renderer and the electron main process in sync about
      // offline capture timing and file storage.
      await saveOfflineScreenshot({
        localId: localSessionId,
        imageArray,
        capturedAt,
      });
      return;
    }

    const formData = new FormData();

    formData.append("session_id", sessionId);
    formData.append("captured_at", capturedAt);

    formData.append(
      "image",
      blob,
      `screenshot_${formatScreenshotTimestamp(capturedAt)}_${safeFilenamePart(
        sessionId,
      )}.png`,
    );

    const response = await API.post("/screenshots/upload", formData, {
      headers: {
        "Content-Type": "multipart/form-data",
      },
    });

    return response.data;
  } catch (error) {
    console.error(error);

    // On upload failure, keep the screenshot locally so the sync module can
    // push it to the backend when connectivity returns.
    if (imageArray) {
      await saveOfflineScreenshot({
        localId: localSessionId,
        serverId: String(sessionId).startsWith("LOCAL-") ? null : sessionId,
        imageArray,
        capturedAt,
      });
    }
  }
}
