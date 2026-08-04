// SyncService: Manages offline queue synchronization with backend
// Uploads screenshots and session data when connection is restored

class SyncService {
  constructor(integration, apiUrl = "http://127.0.0.1:8010") {
    this.integration = integration;
    this.apiUrl = apiUrl;
    this.isSyncing = false;
    this.syncedCount = 0;
    this.totalCount = 0;
    this.callbacks = {
      onSyncStart: null,
      onSyncProgress: null,
      onSyncComplete: null,
      onSyncError: null,
    };
  }

  async startSync(authToken) {
    if (this.isSyncing) {
      console.warn("Sync already in progress");
      return { syncedCount: 0, message: "Sync already in progress" };
    }

    this.isSyncing = true;
    this.syncedCount = 0;
    this.totalCount = 0;

    if (this.callbacks.onSyncStart) {
      this.callbacks.onSyncStart();
    }

    try {
      // Get offline queue from Electron main process
      const queue = await this.integration.getOfflineQueue();

      if (!queue.sessions || queue.sessions.length === 0) {
        this.isSyncing = false;
        const result = { message: "Nothing to sync", syncedCount: 0 };
        if (this.callbacks.onSyncComplete) {
          this.callbacks.onSyncComplete(result);
        }
        return result;
      }

      this.totalCount = queue.sessions.length;

      // Sync each session
      for (const session of queue.sessions) {
        try {
          await this._syncSession(session, authToken);
          this.syncedCount += 1;

          if (this.callbacks.onSyncProgress) {
            this.callbacks.onSyncProgress({
              current: this.syncedCount,
              total: this.totalCount,
              message: `Syncing ${this.syncedCount}/${this.totalCount} items...`,
            });
          }

          // Mark session as synced in offline storage
          await this.integration.markOfflineSessionSynced(session.localId);
        } catch (error) {
          console.error("Failed to sync session:", error);
          if (this.callbacks.onSyncError) {
            this.callbacks.onSyncError({
              sessionId: session.localId,
              error: error.message,
            });
          }
        }
      }

      this.isSyncing = false;

      const result = {
        message: "All data synced",
        syncedCount: this.syncedCount,
        totalCount: this.totalCount,
      };

      if (this.callbacks.onSyncComplete) {
        this.callbacks.onSyncComplete(result);
      }

      return result;
    } catch (error) {
      this.isSyncing = false;
      console.error("Sync failed:", error);
      if (this.callbacks.onSyncError) {
        this.callbacks.onSyncError(error);
      }
      throw error;
    }
  }

  async _syncSession(session, authToken) {
    const serverSessionId = await this._ensureServerSession(session, authToken);
    if (!serverSessionId) {
      throw new Error("Unable to create or resolve backend session for sync.");
    }

    const syncSession = {
      ...session,
      serverId: serverSessionId,
    };

    // Upload screenshots first
    if (syncSession.screenshots && syncSession.screenshots.length > 0) {
      for (const screenshot of syncSession.screenshots) {
        await this._uploadScreenshot(syncSession, screenshot, authToken);
      }
    }

    // Update session data on backend
    if (syncSession.endedAt || syncSession.status === "closed") {
      await this._updateSessionOnBackend(syncSession, authToken);
    }
  }

  async _ensureServerSession(session, authToken) {
    if (session.serverId) {
      return session.serverId;
    }

    if (session.localId && !String(session.localId).startsWith("LOCAL-")) {
      return session.localId;
    }

    const response = await fetch(`${this.apiUrl}/tracking/sessions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${authToken}`,
      },
    });

    if (!response.ok) {
      throw new Error(`Session create failed: ${response.statusText}`);
    }

    const createdSession = await response.json();
    if (this.integration?.updateOfflineSession) {
      await this.integration.updateOfflineSession(session.localId, {
        serverId: createdSession.session_id,
      });
    }

    return createdSession.session_id;
  }

  async _uploadScreenshot(session, screenshot, authToken) {
    try {
      // Read screenshot file from offline storage
      const imageArray = await this.integration.readOfflineScreenshot(
        screenshot.filePath,
      );

      // Create FormData for upload
      const formData = new FormData();
      formData.append("session_id", session.serverId || session.localId);
      formData.append("captured_at", screenshot.capturedAt);
      formData.append(
        "image",
        new Blob([new Uint8Array(imageArray)], { type: "image/png" }),
        `${screenshot.fileName}`,
      );

      const response = await fetch(`${this.apiUrl}/screenshots/upload`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${authToken}`,
        },
        body: formData,
      });

      if (!response.ok) {
        throw new Error(`Upload failed: ${response.statusText}`);
      }

      return await response.json();
    } catch (error) {
      console.error("Screenshot upload error:", error);
      throw error;
    }
  }

  async _updateSessionOnBackend(session, authToken) {
    try {
      const response = await fetch(
        `${this.apiUrl}/tracking/sessions/${session.serverId}/close`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({
            elapsed_seconds: session.elapsedSeconds || 0,
            end_time: session.endedAt,
          }),
        },
      );

      if (!response.ok) {
        throw new Error(`Update failed: ${response.statusText}`);
      }

      return await response.json();
    } catch (error) {
      console.error("Session update error:", error);
      throw error;
    }
  }

  stop() {
    // Could add cancellation logic here if needed
  }

  getState() {
    return {
      isSyncing: this.isSyncing,
      syncedCount: this.syncedCount,
      totalCount: this.totalCount,
      progress:
        this.totalCount > 0 ? (this.syncedCount / this.totalCount) * 100 : 0,
    };
  }

  onSyncStart(callback) {
    this.callbacks.onSyncStart = callback;
  }

  onSyncProgress(callback) {
    this.callbacks.onSyncProgress = callback;
  }

  onSyncComplete(callback) {
    this.callbacks.onSyncComplete = callback;
  }

  onSyncError(callback) {
    this.callbacks.onSyncError = callback;
  }
}

export default SyncService;
