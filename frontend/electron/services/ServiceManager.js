// ServiceManager: Central orchestrator for all application services
// Manages lifecycle of Timer, Screenshot, NetworkMonitor, and Sync services
// All timer state management is protected in the main process

import TimerService from "./TimerService.js";
import ScreenshotService from "./ScreenshotService.js";
import NetworkMonitorService from "./NetworkMonitorService.js";
import SyncService from "./SyncService.js";

// Change this value to control how often screenshots are captured.
// Example: 10 * 1000 = 10 seconds, 60 * 1000 = 1 minute.
const SCREENSHOT_CAPTURE_INTERVAL_MS = 10 * 1000;

class ServiceManager {
  constructor(ipcMain, apiUrl = "http://127.0.0.1:8010", integration = {}) {
    this.ipcMain = ipcMain;
    this.apiUrl = apiUrl;
    this.integration = integration;

    // Initialize services
    this.timerService = new TimerService();
    this.screenshotService = new ScreenshotService(integration);
    this.networkMonitor = new NetworkMonitorService(apiUrl);
    this.syncService = new SyncService(integration, apiUrl);

    // State management
    this.currentSessionId = null;
    this.currentUserId = null;
    this.authToken = null;
    this.isOffline = false;
    this.pausedForNetwork = false;
    this.userChoseContinueOffline = false; // Suppress auto-pause after user continues offline

    this._setupEventHandlers();
  }

  _emit(channel, payload) {
    if (this.integration?.emitEvent) {
      this.integration.emitEvent(channel, payload);
      return;
    }

    if (this.ipcMain?.emit) {
      this.ipcMain.emit(channel, payload);
    }
  }

  _setupEventHandlers() {
    // Network monitoring
    this.networkMonitor.onOnline(() => {
      console.log("ServiceManager: Network online detected");
      this._handleNetworkOnline();
    });

    this.networkMonitor.onOffline(() => {
      console.log("ServiceManager: Network offline detected");
      this._handleNetworkOffline();
    });

    // Timer callbacks
    this.timerService.onTick((elapsed) => {
      // Timer tick - notify renderer
      this._emit("timer-tick", elapsed);
    });

    this.timerService.onPause((elapsed) => {
      console.log("ServiceManager: Timer paused at", elapsed);
      this.screenshotService.pause();
      this.syncService.stop();
    });

    this.timerService.onResume((elapsed) => {
      console.log("ServiceManager: Timer resumed from", elapsed);
      if (this.currentSessionId) {
        this.screenshotService.resume();
        // Sync service resumes automatically when network reconnects
      }
    });

    this.timerService.onMilestone((milestone) => {
      console.log("ServiceManager: Milestone reached", milestone);
      // Pause the timer and screenshot service until user acknowledges
      try {
        this.timerService.pause();
      } catch (error) {
        console.warn("ServiceManager: Timer milestone pause failed", error);
      }
      try {
        this.screenshotService.pause();
      } catch (error) {
        console.warn(
          "ServiceManager: Screenshot milestone pause failed",
          error,
        );
      }

      this._emit("milestone-alert", milestone);
    });

    this.timerService.onComplete((completion) => {
      console.log("ServiceManager: 12-hour session complete");
      this._handleSessionComplete(completion).catch((error) => {
        console.error("ServiceManager: Session completion failed", error);
      });
    });

    // Screenshot callbacks
    this.screenshotService.onCaptured((capture) => {
      this._emit("screenshot-captured", {
        sessionId: capture.sessionId,
        timestamp: capture.timestamp,
        bytes: capture.data?.length ?? 0,
        stored: false,
        uploaded: false,
      });

      this._persistScreenshot(capture).catch((error) => {
        console.warn("ServiceManager: Screenshot persistence failed", error);
      });
    });

    this.screenshotService.onError((error) => {
      console.error("ServiceManager: Screenshot error", error);
    });

    // Sync callbacks: forward progress to renderer
    this.syncService.onSyncStart(() => {
      this._emit("sync-start");
    });

    this.syncService.onSyncProgress((progress) => {
      this._emit("sync-progress", progress);
    });

    this.syncService.onSyncComplete((result) => {
      this._emit("sync-complete", result);
    });

    this.syncService.onSyncError((err) => {
      this._emit("sync-error", err);
    });
  }

  async _persistScreenshot(capture) {
    if (await this._uploadScreenshot(capture)) {
      console.log(
        `ServiceManager: Screenshot uploaded for session ${capture.sessionId}`,
      );
      this._emit("screenshot-persisted", {
        sessionId: capture.sessionId,
        timestamp: capture.timestamp,
        bytes: capture.data?.length ?? 0,
        stored: false,
        uploaded: true,
      });
      return;
    }

    if (this.integration?.saveOfflineScreenshot) {
      const saved = await this.integration.saveOfflineScreenshot({
        localId: this.currentSessionId,
        serverId: this._canUploadScreenshots() ? this.currentSessionId : null,
        imageArray: capture.data,
        capturedAt: capture.timestamp,
      });

      console.log(
        `ServiceManager: Screenshot saved offline at ${saved?.filePath || "unknown path"}`,
      );
      this._emit("screenshot-persisted", {
        sessionId: capture.sessionId,
        timestamp: capture.timestamp,
        bytes: capture.data?.length ?? 0,
        stored: saved?.stored ?? true,
        uploaded: false,
      });
      return;
    }

    this._emit("screenshot-persisted", {
      sessionId: capture.sessionId,
      timestamp: capture.timestamp,
      bytes: capture.data?.length ?? 0,
    });
  }

  async login(userId, sessionId, authToken) {
    console.log("ServiceManager: Login - preparing paused session", sessionId);
    this.timerService.stop();
    this.screenshotService.stop();
    this.syncService.stop();

    this.currentUserId = userId;
    this.currentSessionId = sessionId;
    this.authToken = authToken;
    this.isOffline = false;
    this.pausedForNetwork = false;

    // Start network monitoring first
    this.networkMonitor.start();

    this._prepareSession();
    await this._promoteLocalSessionToServer();
    return this.getState();
  }

  _canUploadScreenshots() {
    return (
      !this.isOffline &&
      !this.userChoseContinueOffline &&
      this.authToken &&
      this.currentSessionId &&
      !String(this.currentSessionId).startsWith("LOCAL-")
    );
  }

  async _resolveActiveSessionId() {
    if (!this.currentSessionId) {
      return null;
    }

    const candidate = String(this.currentSessionId);
    if (!candidate.startsWith("LOCAL-") || !this.integration?.getOfflineQueue) {
      return candidate;
    }

    const serverId = await this._getServerSessionIdForLocalId(candidate);
    if (serverId) {
      this.currentSessionId = serverId;
      if (this.screenshotService) {
        this.screenshotService.sessionId = serverId;
      }
      return serverId;
    }

    return candidate;
  }

  async _uploadScreenshot(capture) {
    let targetSessionId = await this._resolveActiveSessionId();
    const isOnlineNow = !this.isOffline;

    // If we have a LOCAL session but are online, try to promote it to a server session first
    if (
      isOnlineNow &&
      !this.userChoseContinueOffline &&
      this.authToken &&
      targetSessionId &&
      String(targetSessionId).startsWith("LOCAL-")
    ) {
      const promotedId = await this._promoteLocalSessionToServer();
      if (promotedId && !String(promotedId).startsWith("LOCAL-")) {
        targetSessionId = promotedId;
      }
    }

    const canUpload =
      isOnlineNow &&
      !this.userChoseContinueOffline &&
      this.authToken &&
      targetSessionId &&
      !String(targetSessionId).startsWith("LOCAL-");

    if (!canUpload || !capture?.data?.length) {
      console.log("ServiceManager: Screenshot upload decision", {
        canUpload,
        isOffline: this.isOffline,
        userChoseContinueOffline: this.userChoseContinueOffline,
        hasToken: Boolean(this.authToken),
        sessionId: this.currentSessionId,
        targetSessionId,
        bytes: capture?.data?.length ?? 0,
      });
      return false;
    }

    try {
      const formData = new FormData();
      const image = new Blob([Uint8Array.from(capture.data)], {
        type: "image/png",
      });

      formData.append("session_id", targetSessionId);
      formData.append("captured_at", capture.timestamp);
      formData.append("image", image, `screenshot-${Date.now()}.png`);

      const response = await fetch(`${this.apiUrl}/screenshots/upload`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${this.authToken}`,
        },
        body: formData,
      });

      if (!response.ok) {
        const message = await response.text().catch(() => response.statusText);
        throw new Error(
          `Screenshot upload failed: ${response.status} ${message}`,
        );
      }

      return true;
    } catch (error) {
      console.warn("ServiceManager: Screenshot upload failed", error);
      return false;
    }
  }

  _prepareSession() {
    // Create session data in offline storage
    if (this.integration?.saveOfflineSession) {
      this.integration.saveOfflineSession({
        localId: this.currentSessionId,
        serverId: String(this.currentSessionId).startsWith("LOCAL-")
          ? null
          : this.currentSessionId,
        startedAt: new Date().toISOString(),
        status: "paused",
        screenshots: [],
      });
    }

    // Keep the session ready, but do not start the timer or screenshots.
    this.timerService.reset();
  }

  pauseSession() {
    console.log("ServiceManager: Pausing session");
    this.timerService.pause();
    this.screenshotService.pause();

    if (this.integration?.updateOfflineSession) {
      this.integration.updateOfflineSession(this.currentSessionId, {
        status: "paused",
      });
    }
  }

  resumeSession() {
    console.log("ServiceManager: Resuming session");

    // If offline, pause after resuming (unless user already chose to continue offline)
    if (this.isOffline && !this.userChoseContinueOffline) {
      console.log("ServiceManager: System is offline, pausing timer");
      this.timerService.pause();
      this.pausedForNetwork = true;
      return;
    }

    const timerState = this.timerService.getState();
    if (!timerState.isRunning && this.currentSessionId) {
      this.timerService.start(this.currentSessionId, timerState.elapsed || 0);
      this.screenshotService.start(
        this.currentSessionId,
        SCREENSHOT_CAPTURE_INTERVAL_MS,
      );
    } else if (!this.currentSessionId) {
      console.warn("ServiceManager: Cannot resume without a session id");
    } else {
      this.timerService.resume();
      this.screenshotService.resume();
    }

    if (this.integration?.updateOfflineSession) {
      this.integration.updateOfflineSession(this.currentSessionId, {
        status: "active",
      });
    }
  }

  async logout() {
    console.log("ServiceManager: Logout - stopping all services");

    const timerState = this.timerService.getState();
    const closingSessionId = this.currentSessionId;

    // Stop all services
    this.timerService.stop();
    this.screenshotService.stop();
    this.networkMonitor.stop();
    this.syncService.stop();

    await this._closeCurrentSession(timerState.elapsed, closingSessionId);

    // Save session as closed to offline storage
    if (this.integration?.updateOfflineSession && closingSessionId) {
      await this.integration.updateOfflineSession(closingSessionId, {
        status: "closed",
        endedAt: new Date().toISOString(),
        elapsedSeconds: timerState.elapsed,
      });
    }

    // Reset state
    this.currentSessionId = null;
    this.currentUserId = null;
    this.authToken = null;
    this.isOffline = false;
    this.pausedForNetwork = false;
    this.userChoseContinueOffline = false;
  }

  async _handleNetworkOffline() {
    // Guard: prevent double invocation if already offline
    if (this.isOffline) {
      console.log("ServiceManager: Already offline, skipping");
      return;
    }

    console.log("ServiceManager: Handling offline state");
    this.isOffline = true;

    // If user has already chosen to continue offline, don't re-pause or show modal
    if (this.userChoseContinueOffline) {
      console.log(
        "ServiceManager: Offline detected but user already chose to continue; skipping auto-pause",
      );
      return;
    }

    this.pausedForNetwork = true;

    // Bug 5 fix: Only pause timer if it's actually running (has timerId)
    const timerState = this.timerService.getState();
    if (timerState.isRunning && !timerState.isPaused) {
      this.timerService.pause();
    }

    // Pause screenshot service
    this.screenshotService.pause();

    // Update session status
    if (this.integration?.updateOfflineSession) {
      await this.integration.updateOfflineSession(this.currentSessionId, {
        status: "offline",
      });
    }

    this._emit("offline-mode-activated", {
      message: "Network disconnected. Tracking is paused until you continue.",
      showContinue: true,
    });
  }

  async _handleNetworkOnline() {
    // Guard: prevent double invocation if already online
    if (!this.isOffline) {
      console.log("ServiceManager: Already online, skipping");
      return;
    }

    console.log("ServiceManager: Handling online state");
    this.isOffline = false;
    this.userChoseContinueOffline = false; // Reset flag when network comes back

    if (this.currentSessionId && this.integration?.updateOfflineSession) {
      await this.integration.updateOfflineSession(this.currentSessionId, {
        status: "paused",
      });
    }

    // Promote any active local session to a backend session ID before syncing.
    await this._promoteLocalSessionToServer();

    let syncResult = null;
    if (this.authToken) {
      try {
        syncResult = await this.syncService.startSync(this.authToken);
      } catch (err) {
        console.warn("ServiceManager: Sync failed during online recovery", err);
      }
    }

    // Re-promote if the session became available during sync.
    await this._promoteLocalSessionToServer();

    // Emit online notification with sync result info
    const syncMessage = syncResult
      ? `Network restored. Synced ${syncResult.syncedCount || 0} item(s).`
      : "Network restored. Offline data is syncing now.";

    this._emit("online-mode-activated", {
      message: syncMessage,
      showContinue: false,
      syncedCount: syncResult?.syncedCount || 0,
      syncComplete: true,
    });
  }

  async markOnline() {
    if (!this.isOffline) {
      return;
    }

    console.log("ServiceManager: Marking network online from renderer");
    this.isOffline = false;
    this.userChoseContinueOffline = false; // Reset flag so uploads go online

    if (this.authToken) {
      await this._promoteLocalSessionToServer();
      await this.syncService.startSync(this.authToken);
    }
  }

  async _closeCurrentSession(
    elapsedSeconds,
    sessionId = this.currentSessionId,
  ) {
    if (!sessionId) {
      return null;
    }

    let targetSessionId = sessionId;
    if (
      String(targetSessionId).startsWith("LOCAL-") &&
      this.integration?.getOfflineQueue
    ) {
      const serverId =
        await this._getServerSessionIdForLocalId(targetSessionId);
      if (serverId) {
        targetSessionId = serverId;
      }
    }

    if (this.authToken && !String(targetSessionId).startsWith("LOCAL-")) {
      try {
        const response = await fetch(
          `${this.apiUrl}/tracking/sessions/${targetSessionId}/close`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${this.authToken}`,
            },
            body: JSON.stringify({
              elapsed_seconds: elapsedSeconds || 0,
              end_time: new Date().toISOString(),
            }),
          },
        );

        if (!response.ok) {
          throw new Error(`Close failed: ${response.statusText}`);
        }

        return response.json();
      } catch (error) {
        console.warn("ServiceManager: Backend close failed", error);
      }
    }

    if (this.integration?.updateOfflineSession) {
      await this.integration.updateOfflineSession(sessionId, {
        status: "closed",
        endedAt: new Date().toISOString(),
        elapsedSeconds: elapsedSeconds || 0,
      });
    }

    return null;
  }

  async _createServerSession() {
    if (!this.authToken) {
      return `LOCAL-${Date.now()}`;
    }

    try {
      const response = await fetch(`${this.apiUrl}/tracking/sessions`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${this.authToken}`,
        },
      });

      if (!response.ok) {
        throw new Error(`Create failed: ${response.statusText}`);
      }

      const session = await response.json();
      return session.session_id;
    } catch (error) {
      console.warn("ServiceManager: Backend session create failed", error);
      return `LOCAL-${Date.now()}`;
    }
  }

  async _getServerSessionIdForLocalId(localId) {
    if (!localId || !String(localId).startsWith("LOCAL-")) {
      return null;
    }
    if (!this.integration?.getOfflineQueue) {
      return null;
    }

    try {
      const queue = await this.integration.getOfflineQueue();
      const session = queue.sessions?.find((item) => item.localId === localId);
      return session?.serverId || null;
    } catch (error) {
      console.warn(
        "ServiceManager: Failed to resolve offline server session id",
        error,
      );
      return null;
    }
  }

  async _promoteLocalSessionToServer() {
    if (
      !this.currentSessionId ||
      !String(this.currentSessionId).startsWith("LOCAL-") ||
      !this.authToken
    ) {
      return null;
    }

    const localId = this.currentSessionId;
    const existingServerId = await this._getServerSessionIdForLocalId(localId);
    if (existingServerId) {
      this.currentSessionId = existingServerId;
      if (this.screenshotService) {
        this.screenshotService.sessionId = existingServerId;
      }
      return existingServerId;
    }

    if (!this.integration?.updateOfflineSession) {
      return null;
    }

    const serverId = await this._createServerSession();
    if (serverId && !String(serverId).startsWith("LOCAL-")) {
      await this.integration.updateOfflineSession(localId, {
        serverId,
      });
      this.currentSessionId = serverId;
      if (this.screenshotService) {
        this.screenshotService.sessionId = serverId;
      }
      return serverId;
    }

    return null;
  }

  async _handleSessionComplete(completion) {
    const completedSessionId = this.currentSessionId;
    const completedElapsed = completion?.elapsedSeconds ?? 12 * 60 * 60;

    this.timerService.stop();
    this.screenshotService.stop();
    await this._closeCurrentSession(completedElapsed, completedSessionId);

    const nextSessionId = await this._createServerSession();
    this.currentSessionId = nextSessionId;

    this._emit("session-complete", {
      ...completion,
      previousSessionId: completedSessionId,
      nextSessionId,
    });

    this._prepareSession();
  }

  async continueOffline() {
    console.log("ServiceManager: User chose to continue offline");
    this.pausedForNetwork = false;
    this.isOffline = true;
    this.userChoseContinueOffline = true; // Force local-only capture until a real online event occurs

    // Resume timer and screenshot capture locally while remaining offline.
    try {
      const timerState = this.timerService.getState();
      if (!timerState.isRunning && this.currentSessionId) {
        this.timerService.start(this.currentSessionId, timerState.elapsed || 0);
      } else {
        this.timerService.resume();
      }
    } catch (error) {
      console.warn("ServiceManager: Offline timer resume failed", error);
    }
    try {
      const screenshotState = this.screenshotService.getState();
      if (!screenshotState.isRunning && this.currentSessionId) {
        this.screenshotService.start(
          this.currentSessionId,
          SCREENSHOT_CAPTURE_INTERVAL_MS,
        );
      } else {
        this.screenshotService.resume();
      }
    } catch (error) {
      console.warn("ServiceManager: Offline screenshot resume failed", error);
    }
  }

  getState() {
    return {
      sessionId: this.currentSessionId,
      userId: this.currentUserId,
      isOnline: !this.isOffline,
      timerState: this.timerService.getState(),
      screenshotState: this.screenshotService.getState(),
      syncState: this.syncService.getState(),
    };
  }

  stopAll() {
    console.log("ServiceManager: Stopping all services");
    this.timerService.stop();
    this.screenshotService.stop();
    this.networkMonitor.stop();
    this.syncService.stop();
    this.authToken = null;
  }
}

export default ServiceManager;
