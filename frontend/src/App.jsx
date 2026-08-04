import { useCallback, useEffect, useRef, useState } from "react";
import AuthPage from "./pages/AuthPage.jsx";
import TrackerPage from "./pages/TrackerPage.jsx";
import AdminPage from "./pages/AdminPage.jsx";
import Toast from "./components/ui/Toast.jsx";
import API from "./api/api";
import { clearStoredToken, fetchCurrentUser } from "./services/auth";
import { wait } from "./utils/helpers";

function App() {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [initialSession, setInitialSession] = useState(null);
  const [logoutLoading, setLogoutLoading] = useState(false);
  const [toastMessage, setToastMessage] = useState("");
  const [toastVariant, setToastVariant] = useState("info");
  const toastTimerRef = useRef(null);

  const showToast = useCallback((message, variant = "info") => {
    setToastMessage(message);
    setToastVariant(variant);
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    if (message) {
      toastTimerRef.current = window.setTimeout(() => {
        setToastMessage("");
      }, 3400);
    }
  }, []);

  const prepareSessionForProfile = useCallback(async (profile) => {
    const token = localStorage.getItem("employee-tracker-auth-token");
    let sessionId = `LOCAL-${Date.now()}`;

    try {
      const res = await API.post("/tracking/sessions");
      if (res?.data?.session_id) {
        sessionId = res.data.session_id;
      }
    } catch (err) {
      console.warn(
        "Failed to create server session, starting local session",
        err,
      );
    }

    try {
      if (window.electronAPI?.service?.login) {
        const state = await window.electronAPI.service.login(
          profile.id,
          sessionId,
          token,
          profile.name,
        );

        if (state) {
          sessionId = state.sessionId ?? sessionId;
          setInitialSession({
            sessionId,
            elapsed: state.timerState?.elapsed ?? 0,
            isPaused: state.timerState?.isPaused ?? false,
            running: state.timerState?.isRunning ?? false,
          });
          return;
        }
      }
    } catch (err) {
      console.warn("ServiceManager login failed:", err);
    }

    setInitialSession({
      sessionId,
      elapsed: 0,
      isPaused: false,
      running: false,
    });
  }, []);

  useEffect(() => {
    let mounted = true;

    async function restoreAuth() {
      try {
        const token = localStorage.getItem("employee-tracker-auth-token");
        if (token) {
          const currentUser = await fetchCurrentUser();
          if (mounted && currentUser) {
            setUser(currentUser);
            setInitialSession({
              sessionId: null,
              elapsed: 0,
              isPaused: false,
              running: false,
            });
          }
        }
      } catch (err) {
        if (err?.response?.status === 401 || err?.response?.status === 403) {
          clearStoredToken();
        }
      } finally {
        if (mounted) setLoading(false);
      }
    }

    restoreAuth();

    if (window.electronAPI?.service?.stopAll) {
      window.electronAPI.service.stopAll().catch((error) => {
        console.warn("Failed to stop restored service session:", error);
      });
    }

    return () => {
      mounted = false;
    };
  }, []);

  const handleLogout = async () => {
    setLogoutLoading(true);
    await wait(260);
    setInitialSession(null);
    setUser(null);
    setLogoutLoading(false);
  };

  const handleAuthenticated = async (profile, successMessage) => {
    setUser(profile);
    setInitialSession({
      sessionId: null,
      elapsed: 0,
      isPaused: false,
      running: false,
    });

    if (successMessage) {
      showToast(successMessage, "success");
    } else {
      showToast("Welcome back! Your session is ready.", "success");
    }

    await prepareSessionForProfile(profile);
  };

  return (
    <div className="app-screen animate-fadeIn">
      <Toast message={toastMessage} variant={toastVariant} />
      {loading ? (
        <div className="card card-pad card-loading">
          <div className="loading-message">Checking authentication...</div>
        </div>
      ) : user ? (
        user.is_admin ? (
          <AdminPage user={user} onLogout={handleLogout} />
        ) : (
          <TrackerPage
            user={user}
            onLogout={handleLogout}
            initialSession={initialSession}
            isLoggingOut={logoutLoading}
          />
        )
      ) : (
        <AuthPage onAuthenticated={handleAuthenticated} />
      )}
    </div>
  );
}

export default App;
