// TimerService: Manages work session timer with pause/resume functionality
// Timer state is managed ONLY in main process, never exposed to renderer for modification

class TimerService {
  constructor() {
    this.timerId = null;
    this.elapsed = 0; // in seconds
    this.isPaused = false;
    this.sessionId = null;
    this.callbacks = {
      onTick: null,
      onPause: null,
      onResume: null,
      onMilestone: null,
      onComplete: null,
    };
  }

  start(sessionId, initialElapsed = 0) {
    if (this.timerId) {
      console.warn("Timer already running");
      return;
    }

    this.sessionId = sessionId;
    this.elapsed = initialElapsed;
    this.isPaused = false;

    this.timerId = setInterval(() => {
      if (!this.isPaused) {
        this.elapsed += 1;

        // Trigger tick callback
        if (this.callbacks.onTick) {
          this.callbacks.onTick(this.elapsed);
        }

        // Check 8-hour milestone
        if (this.elapsed === 8 * 60 * 60) {
          if (this.callbacks.onMilestone) {
            this.callbacks.onMilestone({
              type: "8hour",
              message: "You have been working for 8 hours. Take a break!",
            });
          }
        }

        // Check 12-hour completion
        if (this.elapsed >= 12 * 60 * 60) {
          const completedElapsed = this.elapsed;
          this.elapsed = 0;
          if (this.callbacks.onComplete) {
            this.callbacks.onComplete({
              message: "Session complete (12 hrs). Starting fresh session.",
              elapsedSeconds: completedElapsed,
            });
          }
        }
      }
    }, 1000);
  }

  pause() {
    if (!this.isPaused && this.timerId) {
      this.isPaused = true;
      if (this.callbacks.onPause) {
        this.callbacks.onPause(this.elapsed);
      }
    }
  }

  resume() {
    if (this.isPaused && this.timerId) {
      this.isPaused = false;
      if (this.callbacks.onResume) {
        this.callbacks.onResume(this.elapsed);
      }
    }
  }

  stop() {
    if (this.timerId) {
      clearInterval(this.timerId);
      this.timerId = null;
    }
    this.isPaused = false;
    this.sessionId = null;
    this.elapsed = 0;
  }

  reset() {
    this.elapsed = 0;
    this.isPaused = false;
  }

  getState() {
    return {
      elapsed: this.elapsed,
      isPaused: this.isPaused,
      sessionId: this.sessionId,
      isRunning: this.timerId !== null,
    };
  }

  setElapsed(seconds) {
    this.elapsed = Math.max(0, seconds);
  }

  onTick(callback) {
    this.callbacks.onTick = callback;
  }

  onPause(callback) {
    this.callbacks.onPause = callback;
  }

  onResume(callback) {
    this.callbacks.onResume = callback;
  }

  onMilestone(callback) {
    this.callbacks.onMilestone = callback;
  }

  onComplete(callback) {
    this.callbacks.onComplete = callback;
  }
}

export default TimerService;
