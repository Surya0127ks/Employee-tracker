import { captureAndUpload } from "./screenshot";

// Scheduler module: periodically trigger screenshot capture for the active session.
let interval = null;
let isPaused = false;
let currentSessionId = null;
let currentLocalSessionId = null;

export function startScheduler(
  sessionId,
  intervalMs = 10000,
  localSessionId = sessionId,
) {
  // intervalMs controls how often screenshots are captured during an active
  // tracking session. Increase this value to capture less frequently, or
  // decrease it to capture more often.
  currentSessionId = sessionId;
  currentLocalSessionId = localSessionId;
  isPaused = false;
  if (interval) clearInterval(interval);

  // take an immediate screenshot on start to record the session entry point.
  try {
    captureAndUpload(sessionId, localSessionId);
  } catch (err) {
    console.error(err);
  }

  interval = setInterval(() => {
    if (!isPaused && currentSessionId) {
      // periodic screenshot capture interval; this is the main timer for the
      // screenshot module and can be adjusted by passing a different intervalMs.
      captureAndUpload(currentSessionId, currentLocalSessionId);
    }
  }, intervalMs);
}

export function pauseScheduler() {
  isPaused = true;
}

export function resumeScheduler() {
  isPaused = false;
}

export function stopScheduler() {
  currentSessionId = null;
  currentLocalSessionId = null;
  isPaused = false;
  if (interval) {
    clearInterval(interval);
    interval = null;
  }
}
