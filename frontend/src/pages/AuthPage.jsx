import { useCallback, useEffect, useRef, useState } from "react";
import {
  loginUser,
  registerUser,
  adminLoginUser,
  checkAdminExists,
} from "../services/auth";
import { validateEmail, wait } from "../utils/helpers";
import Toast from "../components/ui/Toast.jsx";

function AuthPage({ onAuthenticated }) {
  const [mode, setMode] = useState("signin");
  const [data, setData] = useState({ name: "", email: "", password: "" });
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [toastMessage, setToastMessage] = useState("");
  const [toastVariant, setToastVariant] = useState("info");
  const [registerAsAdmin, setRegisterAsAdmin] = useState(false);
  const [adminAlreadyExists, setAdminAlreadyExists] = useState(null);
  const toastTimerRef = useRef(null);

  const showToast = useCallback((message, variant = "info") => {
    setToastMessage(message);
    setToastVariant(variant);
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    if (message) {
      toastTimerRef.current = window.setTimeout(
        () => setToastMessage(""),
        3400,
      );
    }
  }, []);

  useEffect(() => {
    checkAdminExists().then((exists) => {
      setAdminAlreadyExists(exists);
    });
    
    // Initialize theme from local storage
    const savedTheme = localStorage.getItem("employee-tracker-theme") || "dark";
    document.documentElement.dataset.theme = savedTheme;
    
    return () => {
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const toggleTheme = () => {
    const currentTheme = document.documentElement.dataset.theme;
    const newTheme = currentTheme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = newTheme;
    localStorage.setItem("employee-tracker-theme", newTheme);
  };

  const handleChange = (event) => {
    const { name, value } = event.target;
    setData((current) => ({ ...current, [name]: value }));
    setFieldErrors((current) => ({ ...current, [name]: undefined }));
    setError("");
    setToastMessage("");
  };

  const switchMode = (nextMode) => {
    if (nextMode === mode || loading) {
      return;
    }
    setMode(nextMode);
    setFieldErrors({});
    setError("");
    setToastMessage("");
    setShowPassword(false);
    setData({ name: "", email: "", password: "" });
  };

  const validate = () => {
    const errors = {};
    if (!validateEmail(data.email)) {
      errors.email = "Enter a valid email address.";
    }
    if (data.password.trim().length < 6) {
      errors.password = "Password must be at least 6 characters.";
    }
    if (mode === "signup" && !data.name.trim()) {
      errors.name = "Full name is required.";
    }
    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError("");
    if (!validate()) {
      return;
    }
    setLoading(true);
    try {
      const submit =
        mode === "admin"
          ? adminLoginUser({ email: data.email, password: data.password })
          : mode === "signin"
            ? loginUser({ email: data.email, password: data.password })
            : registerUser({
                name: data.name,
                email: data.email,
                password: data.password,
                register_as_admin: registerAsAdmin,
              });
      const user = await submit;
      if (mode === "admin" && !user?.is_admin) {
        const message = "Admin credentials required. Access denied.";
        setError(message);
        showToast(message, "error");
        setLoading(false);
        return;
      }
      const successMessage =
        mode === "signin" || mode === "admin"
          ? `Welcome back, ${user?.name || "there"}!`
          : "Account created successfully. Welcome aboard!";
      showToast(successMessage, "success");
      await wait(420);
      onAuthenticated(user, successMessage);
    } catch (submitError) {
      const message =
        submitError?.response?.data?.detail ||
        "Unable to continue. Please check your details and try again.";
      setError(message);
      showToast(message, "error");
    } finally {
      setLoading(false);
    }
  };

  const isAdminMode = mode === "admin";
  const pageTitle = isAdminMode
    ? "Admin sign in"
    : mode === "signin"
      ? "Sign in to TrackFlow"
      : "Create account";
  const pageSubtitle = isAdminMode
    ? "Access reports, employee records, and screenshot review tools."
    : mode === "signin"
      ? "Continue to your employee workspace and time tracker."
      : "Set up your employee profile and secure login.";

  return (
    <div className="auth-shell">
      <Toast message={toastMessage} variant={toastVariant} />
      
      {/* Theme Toggle Floating Button */}
      <button 
        className="btn btn-secondary" 
        onClick={toggleTheme}
        title="Toggle Theme"
        style={{ position: 'absolute', top: '1.5rem', right: '1.5rem', zIndex: 100 }}
      >
        🌓 Theme
      </button>

      <div className="auth-frame">
        <section aria-label="TrackFlow overview" className="auth-hero">
          <div>
            <div className="auth-feature-list">
              <div className="auth-brand-row">
                <div className="auth-feature-icon">
                  {isAdminMode ? "AD" : "TF"}
                </div>
              </div>
              <div className="hero-tag">Employee productivity suite</div>
              <h1 className="hero-title">
                Reliable time tracking for focused teams.
              </h1>
              <p className="hero-copy">
                TrackFlow keeps attendance, work sessions, and admin visibility
                in one secure workspace.
              </p>
            </div>
            <div className="auth-feature-list">
              <div className="auth-feature-item">
                <span className="auth-feature-icon">✅</span>
                Secure employee access
              </div>
              <div className="auth-feature-item">
                <span className="auth-feature-icon">📊</span>
                Admin-ready reporting
              </div>
              <div className="auth-feature-item">
                <span className="auth-feature-icon">🔄</span>
                Offline session recovery
              </div>
            </div>
          </div>
        </section>

        <section className="auth-panel">
          <div className="auth-panel-header">
            <div className="auth-panel-subhead">
              {isAdminMode ? "Administrator access" : "Employee access"}
            </div>
            <h2 className="auth-panel-title">{pageTitle}</h2>
            <p className="auth-panel-copy">{pageSubtitle}</p>
          </div>

          {!isAdminMode && (
            <div className="auth-toggle-group">
              <button
                type="button"
                className={`auth-toggle-button ${mode === "signin" ? "active" : ""}`}
                onClick={() => switchMode("signin")}
              >
                Sign in
              </button>
              <button
                type="button"
                className={`auth-toggle-button ${mode === "signup" ? "active" : ""}`}
                onClick={() => switchMode("signup")}
              >
                Register
              </button>
            </div>
          )}

          <form onSubmit={handleSubmit} noValidate className="auth-form">
            {mode === "signup" && (
              <div className="form-group">
                <label className="form-label">Full name</label>
                <input
                  type="text"
                  name="name"
                  value={data.name}
                  onChange={handleChange}
                  placeholder="Enter your full name"
                  disabled={mode !== "signup"}
                  className="form-input"
                />
                {fieldErrors.name && <div className="field-error">{fieldErrors.name}</div>}
              </div>
            )}

            <div className="form-group">
              <label className="form-label">Work email</label>
              <input
                type="email"
                name="email"
                value={data.email}
                onChange={handleChange}
                placeholder="you@company.com"
                className="form-input"
              />
              {fieldErrors.email && <div className="field-error">{fieldErrors.email}</div>}
            </div>

            <div className="form-group">
              <label className="form-label">Password</label>
              <div className="password-field">
                <input
                  type={showPassword ? "text" : "password"}
                  name="password"
                  value={data.password}
                  onChange={handleChange}
                  placeholder={
                    mode === "signin"
                      ? "Enter your password"
                      : "Create a secure password"
                  }
                  className="form-input"
                  style={{ paddingRight: "48px" }}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((current) => !current)}
                  className="password-toggle"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? "🙈" : "👁"}
                </button>
              </div>
              {fieldErrors.password && <div className="field-error">{fieldErrors.password}</div>}
            </div>

            {mode === "signup" && adminAlreadyExists === false && (
              <div className="checkbox-field">
                <label>
                  <input
                    type="checkbox"
                    checked={registerAsAdmin}
                    onChange={(e) => setRegisterAsAdmin(e.target.checked)}
                  />
                  <span>Register as Administrator (first admin setup)</span>
                </label>
                <div className="form-note">
                  Check this if you are the system administrator.
                </div>
              </div>
            )}

            {mode === "signup" && adminAlreadyExists === true && (
              <div className="form-note">
                🔒 Admin account already exists. Registering as an employee.
              </div>
            )}
            {mode === "signup" && adminAlreadyExists === null && (
              <div className="form-note">Checking system configuration...</div>
            )}

            {!isAdminMode && mode === "signin" && (
              <div className="auth-panel-actions">
                <button type="button" className="auth-link-button">
                  Forgot password?
                </button>
              </div>
            )}

            {error && <div className="form-alert">{error}</div>}

            <button
              type="submit"
              disabled={loading}
              className="btn btn-primary"
            >
              {loading ? (
                <>
                  <span className="spinner-inline" />
                  {isAdminMode
                    ? "Signing in..."
                    : mode === "signin"
                      ? "Signing in..."
                      : "Creating account..."}
                </>
              ) : isAdminMode ? (
                "Admin sign in"
              ) : mode === "signin" ? (
                "Sign in"
              ) : (
                "Create account"
              )}
            </button>
          </form>

          <div className="auth-footer">
            {isAdminMode ? (
              <button
                type="button"
                className="auth-link-button"
                onClick={() => switchMode("signin")}
              >
                Back to user login
              </button>
            ) : mode === "signin" ? (
              <>
                Need administrator tools?{" "}
                <button
                  type="button"
                  className="auth-link-button"
                  onClick={() => switchMode("admin")}
                >
                  Login as admin
                </button>
              </>
            ) : (
              <>
                Already registered?{" "}
                <button
                  type="button"
                  className="auth-link-button"
                  onClick={() => switchMode("signin")}
                >
                  Sign in
                </button>
              </>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

export default AuthPage;
