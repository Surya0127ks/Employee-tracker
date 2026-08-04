// ScreenshotService: Captures screenshots at regular intervals
// Uses Electron's desktopCapturer API to capture full-screen screenshots

// Default fallback only. The main app timing is set in ServiceManager.js.
const DEFAULT_SCREENSHOT_CAPTURE_INTERVAL_MS = 5 * 60 * 1000;

class ScreenshotService {
  constructor(integration) {
    this.integration = integration;
    this.intervalId = null;
    this.pendingCaptureId = null;
    this.isCapturing = false;
    this.isRunning = false;
    this.sessionId = null;
    this.captureInterval = DEFAULT_SCREENSHOT_CAPTURE_INTERVAL_MS;
    this.callbacks = {
      onCaptured: null,
      onError: null,
    };
  }

  start(sessionId, intervalMs = DEFAULT_SCREENSHOT_CAPTURE_INTERVAL_MS) {
    if (this.isRunning) {
      console.warn("Screenshot service already running");
      return;
    }

    this.sessionId = sessionId;
    this.captureInterval = intervalMs;
    this.isRunning = true;
    console.log(
      `ScreenshotService: started for session ${sessionId} every ${intervalMs}ms`,
    );

    // Defer the first capture so starting the timer feels instant in the UI.
    this.pendingCaptureId = setTimeout(() => {
      this.pendingCaptureId = null;
      if (this.isRunning) {
        this._captureScreenshot();
      }
    }, 1000);

    // Schedule periodic captures
    this.intervalId = setInterval(() => {
      if (this.isRunning) {
        this._captureScreenshot();
      }
    }, this.captureInterval);
  }

  async _captureScreenshot() {
    if (this.isCapturing) {
      return;
    }

    this.isCapturing = true;
    try {
      if (!this.integration?.takeScreenshot) {
        throw new Error("Screenshot integration not available");
      }
      const screenshotData = await this.integration.takeScreenshot();
      if (screenshotData && this.callbacks.onCaptured) {
        const timestamp = new Date().toISOString();
        console.log(
          `ScreenshotService: captured ${screenshotData.length} bytes at ${timestamp}`,
        );
        this.callbacks.onCaptured({
          sessionId: this.sessionId,
          timestamp,
          data: screenshotData,
        });
      }
    } catch (error) {
      console.error("Screenshot capture failed:", error);
      if (this.callbacks.onError) {
        this.callbacks.onError(error);
      }
    } finally {
      this.isCapturing = false;
    }
  }

  pause() {
    // Clear the interval but keep the service ready to resume
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
    if (this.pendingCaptureId) {
      clearTimeout(this.pendingCaptureId);
      this.pendingCaptureId = null;
    }
    console.log("ScreenshotService: paused");
  }

  resume() {
    if (this.isRunning && !this.intervalId) {
      // Reschedule the interval
      this.intervalId = setInterval(() => {
        if (this.isRunning) {
          this._captureScreenshot();
        }
      }, this.captureInterval);
    }
  }

  stop() {
    this.isRunning = false;
    this.sessionId = null;
    if (this.pendingCaptureId) {
      clearTimeout(this.pendingCaptureId);
      this.pendingCaptureId = null;
    }
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
    console.log("ScreenshotService: stopped");
  }

  getState() {
    return {
      isRunning: this.isRunning,
      sessionId: this.sessionId,
      interval: this.captureInterval,
    };
  }

  onCaptured(callback) {
    this.callbacks.onCaptured = callback;
  }

  onError(callback) {
    this.callbacks.onError = callback;
  }
}

export default ScreenshotService;
