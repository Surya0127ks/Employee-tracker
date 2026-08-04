import { useCallback, useEffect, useRef, useState } from "react";
import API from "../api/api";
import { getNetworkStatus } from "../utils/network";
import { logoutUser } from "../services/auth";
import {
  makeLocalSessionId,
  saveOfflineSession,
  syncOfflineQueue,
} from "../tracking/offlineQueue";
import LoadingSpinner from "../components/ui/LoadingSpinner.jsx";
import Toast from "../components/ui/Toast.jsx";
import TimerRing from "../components/ui/TimerRing.jsx";

const STORAGE_SESSION_KEY = "employee-tracker-session";
const TOAST_LIFETIME = 3400;

function formatTime(seconds) {
  const hrs = Math.floor(seconds / 3600)
    .toString()
    .padStart(2, "0");
  const mins = Math.floor((seconds % 3600) / 60)
    .toString()
    .padStart(2, "0");
  const secs = Math.floor(seconds % 60)
    .toString()
    .padStart(2, "0");
  return `${hrs}:${mins}:${secs}`;
}

function formatTimeShort(seconds) {
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  if (hrs > 0) return `${hrs}h ${mins}m`;
  return `${mins}m`;
}

function shortenSessionId(sessionId) {
  if (!sessionId) return "—";
  if (sessionId.length <= 18) return sessionId;
  if (sessionId.startsWith("LOCAL-")) {
    return `LOCAL-${sessionId.slice(-8)}`;
  }
  return `${sessionId.slice(0, 6)}…${sessionId.slice(-6)}`;
}

const MILESTONES = [
  { pct: 25, label: "25%", icon: "🌅" },
  { pct: 50, label: "Halfway!", icon: "⚡" },
  { pct: 75, label: "75%", icon: "🚀" },
  { pct: 100, label: "Done!", icon: "🎉" },
];

export default function TrackerPage({
  user,
  onLogout,
  initialSession,
  isLoggingOut,
}) {
  const [sessionId, setSessionId] = useState(null);
  const [localSessionId, setLocalSessionId] = useState(null);
  const [serverSessionId, setServerSessionId] = useState(null);
  const [running, setRunning] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [startAt, setStartAt] = useState(null);
  const [screenshotCount, setScreenshotCount] = useState(0);
  const [actionBusy, setActionBusy] = useState(false);
  const [milestone, setMilestone] = useState(null);
  const [showSessionComplete, setShowSessionComplete] = useState(false);
  const [showOfflineModal, setShowOfflineModal] = useState(false);
  const [syncActive, setSyncActive] = useState(false);
  const [syncProgress, setSyncProgress] = useState(0);
  const [syncMessage, setSyncMessage] = useState("");
  const [todayTotal, setTodayTotal] = useState(0);
  const [, setTick] = useState(0);
  const [themeMode, setThemeMode] = useState(
    () => localStorage.getItem("employee-tracker-theme") || "dark",
  );
  const [workdaySeconds, setWorkdaySeconds] = useState(() => {
    const hours = parseInt(
      localStorage.getItem("employee-tracker-workday") || "8",
      10,
    );
    return Number.isNaN(hours) ? 8 * 3600 : hours * 3600;
  });
  const [networkOffline, setNetworkOffline] = useState(
    typeof navigator !== "undefined" && "onLine" in navigator
      ? !navigator.onLine
      : false,
  );
  const [networkPaused, setNetworkPaused] = useState(false);
  const [offlineOverride, setOfflineOverride] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState(() =>
    typeof navigator !== "undefined" && "onLine" in navigator
      ? navigator.onLine
        ? "Online"
        : "Offline"
      : "Unknown",
  );
  const [networkInfo, setNetworkInfo] = useState("");
  const [toastMessage, setToastMessage] = useState("");
  const [toastVariant, setToastVariant] = useState("neutral");
  const toastTimerRef = useRef(null);
  const autoResumeTimerRef = useRef(null);
  const networkPausedRef = useRef(false);

  useEffect(() => {
    document.documentElement.dataset.theme = themeMode;
    localStorage.setItem("employee-tracker-theme", themeMode);
  }, [themeMode]);

  const toggleTheme = () =>
    setThemeMode((c) => (c === "dark" ? "light" : "dark"));

  const clearAutoResumeTimer = useCallback(() => {
    if (autoResumeTimerRef.current) {
      window.clearTimeout(autoResumeTimerRef.current);
      autoResumeTimerRef.current = null;
    }
  }, []);

  const showToast = useCallback((message, variant = "info") => {
    setToastMessage(message);
    setToastVariant(variant);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(
      () => setToastMessage(""),
      TOAST_LIFETIME,
    );
  }, []);

  async function handleContinue() {
    try {
      clearAutoResumeTimer();
    } catch (err) { /* ignore */ }
    try {
      if (window.electronAPI?.setAlwaysOnTop)
        await window.electronAPI.setAlwaysOnTop(false);
    } catch (err) { /* ignore */ }
    const isNavigatorOnline =
      typeof navigator !== "undefined" && "onLine" in navigator
        ? navigator.onLine
        : false;
    setNetworkPaused(false);
    networkPausedRef.current = false;
    setOfflineOverride(!isNavigatorOnline);
    setShowOfflineModal(false);
    setConnectionStatus(isNavigatorOnline ? "Online" : "Unknown");
    try {
      if (window.electronAPI?.service?.continueOffline)
        await window.electronAPI.service.continueOffline();
    } catch (err) { /* ignore */ }
    if (isNavigatorOnline) {
      try {
        await syncOfflineQueue();
      } catch (err) { /* ignore */ }
    }
  }

  const pauseForNetwork = useCallback(
    (message = "Network disconnected. Tracking paused until you continue.") => {
      const pausedAt = Date.now();
      const nextElapsed =
        running && startAt
          ? elapsed + Math.floor((pausedAt - startAt) / 1000)
          : elapsed;
      setElapsed(nextElapsed);
      setRunning(false);
      setIsPaused(true);
      setStartAt(null);
      setNetworkPaused(true);
      networkPausedRef.current = true;
      setOfflineOverride(false);
      setNetworkOffline(true);
      setConnectionStatus("Offline");
      setShowOfflineModal(true);
      setNetworkInfo(message);
      try {
        if (window.electronAPI?.service?.pause)
          window.electronAPI.service.pause().catch(() => {});
      } catch (err) { /* ignore */ }
      const localId = localSessionId || makeLocalSessionId();
      if (!localSessionId) setLocalSessionId(localId);
      saveOfflineSession({
        localId,
        serverId: serverSessionId,
        startedAt: startAt
          ? new Date(startAt).toISOString()
          : new Date().toISOString(),
        status: "offline",
        screenshots: [],
      }).catch(() => {});
      // Keep the main tracker window normal while offline.
      // The overlay notification itself will stay on top.
    },
    [elapsed, localSessionId, running, serverSessionId, startAt],
  );

  useEffect(() => {
    if (!initialSession) return;
    const id = initialSession.sessionId ?? null;
    setSessionId(id);
    if (String(id ?? "").startsWith("LOCAL-")) {
      setLocalSessionId(id);
      setServerSessionId(null);
    } else {
      setServerSessionId(id);
      setLocalSessionId(null);
    }
    setElapsed(initialSession.elapsed ?? 0);
    setIsPaused(initialSession.isPaused ?? false);
    setRunning(initialSession.running ?? false);
    setStartAt(initialSession.running ? Date.now() : null);
  }, [initialSession]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      clearAutoResumeTimer();
    };
  }, [clearAutoResumeTimer]);

  useEffect(() => {
    const hours = parseInt(
      (user?.workday_hours ??
        localStorage.getItem("employee-tracker-workday")) ||
        "8",
      10,
    );
    const normalizedHours = Number.isNaN(hours) ? 8 : hours;
    setWorkdaySeconds(normalizedHours * 3600);
    localStorage.setItem("employee-tracker-workday", String(normalizedHours));
  }, [user?.workday_hours]);

  const progressElapsed =
    running && startAt
      ? elapsed + Math.floor((Date.now() - startAt) / 1000)
      : elapsed;
  const rawProgress = (progressElapsed / workdaySeconds) * 100;
  const progressPct = Math.min(100, Math.round(rawProgress));
  const progressFillPct = progressElapsed > 0 ? Math.max(rawProgress, 1) : 0;
  const badgeStatus = running ? "Running" : sessionId ? "Paused" : "Stopped";
  const connectionLabel = networkPaused
    ? "Offline - Paused"
    : networkOffline
      ? "Offline"
      : connectionStatus || "Online";
  const connectionClass = networkPaused
    ? "status-pill--danger"
    : networkOffline
      ? "status-pill--warning"
      : "status-pill--success";

  useEffect(() => {
    if (initialSession) return;
    const saved = localStorage.getItem(STORAGE_SESSION_KEY);
    if (saved) {
      try {
        const p = JSON.parse(saved);
        setSessionId(p.sessionId);
        setLocalSessionId(p.localSessionId ?? p.sessionId ?? null);
        setServerSessionId(p.serverSessionId ?? null);
        setElapsed(p.elapsed || 0);
        setIsPaused(Boolean(p.sessionId));
        setRunning(false);
        setStartAt(null);
      } catch {
        localStorage.removeItem(STORAGE_SESSION_KEY);
      }
    }
  }, [initialSession]);

  useEffect(() => {
    if (running) {
      const iv = window.setInterval(() => setTick((v) => v + 1), 1000);
      return () => window.clearInterval(iv);
    }
  }, [running]);

  useEffect(() => {
    const onOffline = () => {
      setNetworkOffline(true);
      setConnectionStatus("Offline");
      setNetworkInfo("Network disconnected.");
      if (window.electronAPI?.notifyNetworkOffline) {
        window.electronAPI.notifyNetworkOffline().catch(() => {});
        return;
      }
      pauseForNetwork();
    };
    const onOnline = async () => {
      setNetworkOffline(false);
      setNetworkPaused(false);
      networkPausedRef.current = false;
      setOfflineOverride(false);
      setShowOfflineModal(false);
      setConnectionStatus("Online");
      if (window.electronAPI?.notifyNetworkOnline) {
        window.electronAPI.notifyNetworkOnline().catch(() => {});
        return;
      }
      if (window.electronAPI?.service?.setOnline)
        window.electronAPI.service.setOnline().catch(() => {});
      if (!window.electronAPI?.service) {
        syncOfflineQueue((prog) => {
          setSyncActive(true);
          setSyncProgress(Math.round((prog.current / (prog.total || 1)) * 100));
          setSyncMessage(prog.message || "Syncing...");
        })
          .then((r) => {
            if (r?.syncedCount >= 0)
              setSyncMessage(`Synced ${r.syncedCount} item(s).`);
            window.setTimeout(() => {
              setSyncActive(false);
              setSyncProgress(0);
              setSyncMessage("");
            }, 2500);
          })
          .catch(() => setSyncMessage("Sync failed."));
      }
    };
    window.addEventListener("offline", onOffline);
    window.addEventListener("online", onOnline);
    return () => {
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("online", onOnline);
    };
  }, [pauseForNetwork, running, showToast, networkPaused]);

  useEffect(() => {
    let cancelled = false;
    const check = async () => {
      const ok =
        typeof navigator !== "undefined" && "onLine" in navigator
          ? navigator.onLine
          : true;
      if (!ok) {
        setNetworkOffline(true);
        if (
          !window.electronAPI?.service &&
          running &&
          !networkPaused &&
          !offlineOverride
        )
          pauseForNetwork(
            "Network disconnected. Tracking paused until you continue.",
          );
        return;
      }
      setNetworkOffline(false);
      setNetworkPaused(false);
      networkPausedRef.current = false;
      setOfflineOverride(false);
      setConnectionStatus("Online");
    };
    check();
    const iv = window.setInterval(check, 5000);
    return () => {
      cancelled = true;
      window.clearInterval(iv);
    };
  }, [networkPaused, offlineOverride, pauseForNetwork, running]);

  useEffect(() => {
    let mounted = true;
    async function init() {
      try {
        if (window.electronAPI?.service?.getState) {
          const st = await window.electronAPI.service.getState();
          if (!mounted || !st) return;
          setSessionId(st.sessionId ?? sessionId);
          setServerSessionId(st.sessionId ?? serverSessionId);
          setElapsed(st.timerState?.elapsed ?? elapsed);
          setIsPaused(st.timerState?.isPaused ?? isPaused);
          const isRunning =
            (st.timerState?.isRunning ?? running) && !st.timerState?.isPaused;
          setRunning(isRunning);
          setStartAt(isRunning ? Date.now() : null);
        }
      } catch (err) { /* ignore */ }
    }
    init();
    const onTick = (v) => setElapsed(v ?? 0);
    const onScreenshot = () => setScreenshotCount((c) => c + 1);
    const onOfflineMode = (p) => {
      if (window.electronAPI?.service) {
        setNetworkOffline(true);
        setNetworkPaused(true);
        networkPausedRef.current = true;
        setRunning(false);
        setIsPaused(true);
        setStartAt(null);
        setConnectionStatus("Offline");
        setNetworkInfo(p?.message || "Network disconnected. Tracking paused.");
        return;
      }
      pauseForNetwork(p?.message || "Network disconnected. Tracking paused.");
    };
    const onOnlineMode = (p) => {
      setNetworkOffline(false);
      setNetworkPaused(false);
      networkPausedRef.current = false;
      setOfflineOverride(false);
      setConnectionStatus("Online");
      if (networkPaused)
        setNetworkInfo(
          p?.message || "Network restored. Offline data is syncing now.",
        );
    };
    const onMilestone = (p) => {
      setMilestone(p);
      setRunning(false);
      setIsPaused(true);
    };
    const onSessionComplete = (p) => {
      setShowSessionComplete(true);
      setSessionId(p?.nextSessionId ?? null);
      setLocalSessionId(
        String(p?.nextSessionId ?? "").startsWith("LOCAL-")
          ? p.nextSessionId
          : null,
      );
      setServerSessionId(
        String(p?.nextSessionId ?? "").startsWith("LOCAL-")
          ? null
          : (p?.nextSessionId ?? null),
      );
      setElapsed(0);
      setRunning(true);
      setIsPaused(false);
      setStartAt(Date.now());
      setScreenshotCount(0);
    };
    const cleanups = [];
    if (window.electronAPI?.onTimerTick)
      cleanups.push(window.electronAPI.onTimerTick(onTick));
    if (window.electronAPI?.onScreenshotCaptured)
      cleanups.push(window.electronAPI.onScreenshotCaptured(onScreenshot));
    if (window.electronAPI?.onMilestoneAlert)
      cleanups.push(window.electronAPI.onMilestoneAlert(onMilestone));
    if (window.electronAPI?.onSessionComplete)
      cleanups.push(window.electronAPI.onSessionComplete(onSessionComplete));
    if (window.electronAPI?.onOfflineModeActivated)
      cleanups.push(window.electronAPI.onOfflineModeActivated(onOfflineMode));
    if (window.electronAPI?.onOnlineModeActivated)
      cleanups.push(window.electronAPI.onOnlineModeActivated(onOnlineMode));
    return () => {
      mounted = false;
      cleanups.forEach((c) => {
        if (typeof c === "function") c();
      });
    };
  }, [
    elapsed,
    isPaused,
    pauseForNetwork,
    running,
    serverSessionId,
    sessionId,
    showToast,
  ]);

  useEffect(() => {
    localStorage.setItem(
      STORAGE_SESSION_KEY,
      JSON.stringify({
        sessionId,
        localSessionId,
        serverSessionId,
        elapsed,
        running,
        startAt,
      }),
    );
  }, [sessionId, localSessionId, serverSessionId, elapsed, running, startAt]);
  // Removed the local 100% force pause so employees can work overtime

  const handleStart = async () => {
    if (running || actionBusy) return;
    if (networkPaused && !offlineOverride) {
      showToast(
        "Tracking paused due to network. Resuming offline...",
        "warning",
      );
      setOfflineOverride(true);
      await handleContinue();
    }
    setActionBusy(true);
    try {
      const isNavigatorOnline =
        typeof navigator !== "undefined" && "onLine" in navigator
          ? navigator.onLine
          : true;
      if (isNavigatorOnline) {
        setNetworkOffline(false);
        setConnectionStatus("Online");
      }
      if (window.electronAPI?.service?.getState) {
        const st = await window.electronAPI.service.getState();
        if (!st?.sessionId) {
          const sid = sessionId || localSessionId || makeLocalSessionId();
          const token = localStorage.getItem("employee-tracker-auth-token");
          try {
            if (window.electronAPI?.service?.login) {
              await window.electronAPI.service.login(
                user?.id || "",
                sid,
                token,
                user?.name,
              );
              setSessionId(sid);
            }
          } catch (err) { /* ignore */ }
        }
      }
      if (window.electronAPI?.service?.resume) {
        try {
          await window.electronAPI.service.resume();
        } catch (err) { /* ignore */ }
      }
      setRunning(true);
      setIsPaused(false);
      setStartAt(Date.now());
      showToast("Tracking started.", "success");
    } catch (err) {
      setRunning(false);
      setIsPaused(true);
      setStartAt(null);
      showToast("Unable to resume tracking.", "error");
    } finally {
      setActionBusy(false);
    }
  };

  const handleStop = async () => {
    if (!running || actionBusy) return;
    const stoppedAt = Date.now();
    const nextElapsed = startAt
      ? elapsed + Math.floor((stoppedAt - startAt) / 1000)
      : elapsed;
    setActionBusy(true);
    setElapsed(nextElapsed);
    setRunning(false);
    setIsPaused(true);
    setStartAt(null);
    try {
      if (window.electronAPI?.service?.pause)
        await window.electronAPI.service.pause();
      setTodayTotal((prev) => prev + nextElapsed);
      showToast("Tracking stopped.", "warning");
    } catch (err) {
      showToast("Unable to stop tracking.", "error");
    } finally {
      setActionBusy(false);
    }
  };

  const handleLogoutClick = () => {
    (async () => {
      try {
        if (window.electronAPI?.service?.logout)
          await window.electronAPI.service.logout();
      } catch (err) { /* ignore */ }
      try {
        await logoutUser();
      } catch (err) { /* ignore */ }
      localStorage.removeItem(STORAGE_SESSION_KEY);
      onLogout();
    })();
  };

  const nextMilestone =
    MILESTONES.find((m) => m.pct > progressPct) ||
    MILESTONES[MILESTONES.length - 1];
  const remaining = Math.max(0, workdaySeconds - progressElapsed);
  const isSessionPaused = !running && isPaused && sessionId;
  const startButtonText = actionBusy
    ? "Working..."
    : running
      ? "⏸ Pause"
      : isSessionPaused
        ? "▶ Resume"
        : "▶ Start";

  return (
    <div
      className={`animate-slideInRight tracker-panel ${isLoggingOut ? "fade-out" : ""}`}
    >
      <Toast
        message={toastMessage}
        variant={toastVariant}
        position="top-right"
      />

      {/* Modals */}
      {milestone && (
        <div className="modal-backdrop">
          <div className="modal-card card-pad">
            <h3 className="modal-title">🎯 Milestone reached</h3>
            <p className="muted">You have successfully completed your 8 working hrs.</p>
            <div className="dialog-actions">
              <button
                type="button"
                onClick={() => {
                  try {
                    window.electronAPI?.service?.ackMilestone?.();
                  } catch (err) { /* ignore */ }
                  setMilestone(null);
                  handleStart();
                }}
                className="btn btn-primary"
              >
                Continue
              </button>
              <button
                type="button"
                onClick={() => {
                  try {
                    window.electronAPI?.service?.ackMilestone?.();
                  } catch (err) { /* ignore */ }
                  setMilestone(null);
                  handleStop();
                }}
                className="btn btn-danger"
              >
                Done for today
              </button>
            </div>
          </div>
        </div>
      )}
      {showSessionComplete && (
        <div className="modal-backdrop">
          <div className="modal-card card-pad">
            <h3 className="modal-title">✅ Session complete</h3>
            <p className="muted">
              You reached the configured session limit. Great work today!
            </p>
            <div className="dialog-actions">
              <button
                type="button"
                onClick={() => {
                  setShowSessionComplete(false);
                  try {
                    window.electronAPI?.service?.stopAll?.();
                  } catch (err) { /* ignore */ }
                }}
                className="btn btn-primary"
              >
                Close session
              </button>
            </div>
          </div>
        </div>
      )}
      {showOfflineModal && (
        <div className="modal-backdrop offline">
          <div className="modal-card card-pad offline">
            <h3 className="modal-title offline">🌐 Network Disconnected</h3>
            <p className="muted">{networkInfo}</p>
            <div className="dialog-actions">
              {networkPaused && (
                <button
                  type="button"
                  onClick={handleContinue}
                  className="btn btn-primary"
                >
                  Continue Offline
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* HEADER (Moved inside unified card) */}
      {/* Main content area */}
      <div className="dashboard-center tracker-compact-wrapper tracker-wide-wrapper">
        <div className="tracker-unified-card">
          
          {/* HEADER (Now part of the widget) */}
          <div className="dashboard-header tracker-inner-header">
            <div className="dashboard-header-left">
              <div className="brand-small">TF</div>
              <div>
                <div className="dashboard-title">Employee Tracker</div>
                <div className="dashboard-header-stats">
                  <span className="dashboard-stat-badge">{shortenSessionId(sessionId)}</span>
                  <span className="stat-card-divider">•</span>
                  <span><strong>{user?.name || "Employee"}</strong></span>
                </div>
              </div>
            </div>
            <div className="dashboard-header-actions">
              {syncActive && (
                <div className="sync-box">
                  <div className="small-text">{syncMessage}</div>
                  <div className="sync-progress" style={{ "--sync-width": `${syncProgress}%` }}><div className="fill" /></div>
                </div>
              )}
              <div className={`status-pill ${connectionClass}`}>
                <span className={`status-dot ${connectionClass.replace("status-pill--", "status-dot--")}`} />
                {connectionLabel}
              </div>
              <div className={`status-pill ${running ? "status-pill--success" : isPaused ? "status-pill--paused" : "status-pill--danger"}`}>
                <span className={`status-dot ${running ? "status-dot--success" : isPaused ? "status-dot--paused" : "status-dot--danger"}`} />
                {badgeStatus}
              </div>
              <button type="button" onClick={toggleTheme} className="btn btn-primary theme-toggle-btn">
                {themeMode === "dark" ? "☀ Light mode" : "🌙 Dark mode"}
              </button>
              <button type="button" onClick={handleLogoutClick} className={`btn btn-ghost logout-btn ${isLoggingOut ? "is-loading" : ""}`} disabled={isLoggingOut}>
                {isLoggingOut ? <LoadingSpinner /> : null}
                {isLoggingOut ? "Logging out..." : "Logout"}
              </button>
            </div>
          </div>

          {/* MAIN WIDGET BODY */}
          <div className="tracker-unified-card-body">
          
            {/* TOP ROW: TIMER & STATS */}
            <div className="tracker-unified-card-top-row">
              {/* LEFT: TIMER */}
              <div className="tracker-card-left">
                <TimerRing elapsed={progressElapsed} progress={progressFillPct} />
              </div>

              {/* RIGHT: STATS */}
              <div className="tracker-card-right">
                <div className="tracker-stats-section">
              <div className="dashboard-grid dashboard-grid--2col">
                <div className="stat-card">
                  <span className="stat-card-label">Session</span>
                  <span className="stat-card-val">{shortenSessionId(sessionId)}</span>
                </div>
                <div className="stat-card">
                  <span className="stat-card-label">Captures</span>
                  <span className="stat-card-val">{screenshotCount}</span>
                </div>
                <div className="stat-card">
                  <span className="stat-card-label">Elapsed</span>
                  <span className="stat-card-val stat-card-large">
                    {formatTime(progressElapsed)}
                  </span>
                </div>
                <div className="stat-card">
                  <span className="stat-card-label">Remaining</span>
                  <span className="stat-card-val stat-card-remaining">
                    {progressPct >= 100 ? "Done" : formatTime(remaining)}
                  </span>
                </div>
              </div>
            </div>
            </div>
            </div>

            {/* BOTTOM ROW: FULL WIDTH PROGRESS */}
            <div className="tracker-progress-panel tracker-progress-panel--full">
              <div className="tracker-progress-box">
                <div className="tracker-progress-label-row">
                  <span className="tracker-progress-label">Workday progress</span>
                  <span className="tracker-progress-pct">{progressPct}%</span>
                </div>
                <div className="tracker-progress-bar">
                  {MILESTONES.map((m) => (
                    <div
                      key={m.pct}
                      className={`tracker-milestone-marker ${progressPct >= m.pct ? "reached" : ""}`}
                      style={{ left: `${m.pct}%` }}
                    />
                  ))}
                  <div
                    className="tracker-progress-fill"
                    style={{
                      width: progressFillPct > 0 ? `${progressFillPct}%` : "0",
                      minWidth: progressFillPct > 0 ? "6px" : "0",
                    }}
                  />
                </div>
                <div className="tracker-progress-meta">
                  <span className="chip">{nextMilestone.icon}</span>
                  {nextMilestone.label}
                </div>
              </div>
              <div className="tracker-progress-actions">
                <button
                  type="button"
                  onClick={handleStart}
                  disabled={running || actionBusy}
                  className="btn btn-success"
                >
                  {actionBusy ? <LoadingSpinner /> : startButtonText}
                </button>
                <button
                  type="button"
                  onClick={handleStop}
                  disabled={!running || actionBusy}
                  className="btn btn-danger"
                >
                  ⏹ Stop
                </button>
              </div>
            </div>
          </div>

        </div>
      </div>
      <div className="dev-credit">Developed by Suryakant Shah</div>
    </div>
  );
}
