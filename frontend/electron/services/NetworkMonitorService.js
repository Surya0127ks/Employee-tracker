// NetworkMonitorService: Monitors network connectivity
// Periodically pings the API health endpoint to detect connectivity changes

class NetworkMonitorService {
  constructor(apiUrl = "http://127.0.0.1:8010") {
    this.apiUrl = apiUrl;
    this.healthEndpoint = `${apiUrl}/health`;
    this.isOnline = null; // Unknown until first health check completes
    this.checkInterval = 3 * 1000; // 3 seconds for faster network detection
    this.intervalId = null;
    this.callbacks = {
      onOnline: null,
      onOffline: null,
      onStatusChange: null,
    };
  }

  start() {
    // Start periodic health checks from the main process
    this.intervalId = setInterval(() => {
      this._checkHealth();
    }, this.checkInterval);

    // Initial check immediately
    this._checkHealth();
  }

  async _checkHealth() {
    try {
      const controller = new AbortController();
      const id = setTimeout(() => controller.abort(), 5000);
      // Check backend API health directly (Bug 2 fix: use backend endpoint instead of gstatic)
      const response = await fetch(this.healthEndpoint, {
        method: "GET",
        signal: controller.signal,
      });
      clearTimeout(id);

      this._setOnline(response.ok);
    } catch {
      this._setOnline(false);
    }
  }

  _handleOnline() {
    this._setOnline(true);
  }

  _handleOffline() {
    this._setOnline(false);
  }

  _setOnline(online) {
    const wasOnline = this.isOnline;
    this.isOnline = online;

    if (wasOnline !== online) {
      if (online) {
        if (this.callbacks.onOnline) {
          this.callbacks.onOnline();
        }
      } else {
        if (this.callbacks.onOffline) {
          this.callbacks.onOffline();
        }
      }

      if (this.callbacks.onStatusChange) {
        this.callbacks.onStatusChange(online);
      }
    }
  }

  stop() {
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
  }

  getStatus() {
    return {
      isOnline: this.isOnline,
    };
  }

  onOnline(callback) {
    this.callbacks.onOnline = callback;
  }

  onOffline(callback) {
    this.callbacks.onOffline = callback;
  }

  onStatusChange(callback) {
    this.callbacks.onStatusChange = callback;
  }
}

export default NetworkMonitorService;
