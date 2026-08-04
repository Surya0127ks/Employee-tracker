const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("electronAPI", {
  // Screenshot and offline storage
  takeScreenshot: () => ipcRenderer.invoke("take-screenshot"),
  notify: (title, body) => ipcRenderer.invoke("notify", { title, body }),
  setAlwaysOnTop: (enabled) => ipcRenderer.invoke("set-always-on-top", enabled),
  saveOfflineSession: (session) =>
    ipcRenderer.invoke("save-offline-session", session),
  updateOfflineSession: (localId, updates) =>
    ipcRenderer.invoke("update-offline-session", localId, updates),
  saveOfflineScreenshot: (payload) =>
    ipcRenderer.invoke("save-offline-screenshot", payload),
  getOfflineQueue: () => ipcRenderer.invoke("get-offline-queue"),
  clearOfflineQueue: () => ipcRenderer.invoke("clear-offline-queue"),
  readOfflineScreenshot: (filePath) =>
    ipcRenderer.invoke("read-offline-screenshot", filePath),
  markOfflineSessionSynced: (localId) =>
    ipcRenderer.invoke("mark-offline-session-synced", localId),

  // Service Manager API
  service: {
    login: (userId, sessionId, authToken, userName) =>
      ipcRenderer.invoke("service:login", {
        userId,
        sessionId,
        authToken,
        userName,
      }),
    logout: () => ipcRenderer.invoke("service:logout"),
    pause: () => ipcRenderer.invoke("service:pause"),
    resume: () => ipcRenderer.invoke("service:resume"),
    continueOffline: () => ipcRenderer.invoke("service:continue-offline"),
    setOnline: () => ipcRenderer.invoke("service:set-online"),
    ackMilestone: () => ipcRenderer.invoke("service:ack-milestone"),
    getState: () => ipcRenderer.invoke("service:get-state"),
    stopAll: () => ipcRenderer.invoke("service:stop-all"),
  },

  // Event listeners
  onTimerTick: (callback) => {
    const listener = (_event, elapsed) => callback(elapsed);
    ipcRenderer.on("timer-tick", listener);
    return () => ipcRenderer.removeListener("timer-tick", listener);
  },
  onMilestoneAlert: (callback) => {
    const listener = (_event, milestone) => callback(milestone);
    ipcRenderer.on("milestone-alert", listener);
    return () => ipcRenderer.removeListener("milestone-alert", listener);
  },
  onSessionComplete: (callback) => {
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on("session-complete", listener);
    return () => ipcRenderer.removeListener("session-complete", listener);
  },
  onScreenshotCaptured: (callback) => {
    const listener = (_event, capture) => callback(capture);
    ipcRenderer.on("screenshot-captured", listener);
    return () => ipcRenderer.removeListener("screenshot-captured", listener);
  },
  onOfflineModeActivated: (callback) => {
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on("offline-mode-activated", listener);
    return () => ipcRenderer.removeListener("offline-mode-activated", listener);
  },
  onOnlineModeActivated: (callback) => {
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on("online-mode-activated", listener);
    return () => ipcRenderer.removeListener("online-mode-activated", listener);
  },
  onSyncStart: (callback) => {
    const listener = () => callback();
    ipcRenderer.on("sync-start", listener);
    return () => ipcRenderer.removeListener("sync-start", listener);
  },
  onSyncProgress: (callback) => {
    const listener = (_event, progress) => callback(progress);
    ipcRenderer.on("sync-progress", listener);
    return () => ipcRenderer.removeListener("sync-progress", listener);
  },
  onSyncComplete: (callback) => {
    const listener = (_event, result) => callback(result);
    ipcRenderer.on("sync-complete", listener);
    return () => ipcRenderer.removeListener("sync-complete", listener);
  },
  onSyncError: (callback) => {
    const listener = (_event, error) => callback(error);
    ipcRenderer.on("sync-error", listener);
    return () => ipcRenderer.removeListener("sync-error", listener);
  },
  // Immediate network status (instant notification, no 30s delay)
  notifyNetworkOffline: () => ipcRenderer.invoke("network:offline"),
  notifyNetworkOnline: () => ipcRenderer.invoke("network:online"),

  // Overlay helpers
  getOverlayMessage: () => ipcRenderer.invoke("get-overlay-message"),
  overlayContinue: () => ipcRenderer.invoke("overlay-continue"),
  onOverlayInit: (callback) => {
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on("overlay:init", listener);
    return () => ipcRenderer.removeListener("overlay:init", listener);
  },
  onOverlayUpdate: (callback) => {
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on("overlay:update", listener);
    return () => ipcRenderer.removeListener("overlay:update", listener);
  },
  showOverlayNotification: (message) =>
    ipcRenderer.invoke("overlay:show-message", message),
  overlayClose: () => ipcRenderer.invoke("close-overlay"),
});
