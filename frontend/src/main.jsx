import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./styles/index.css";
import "./styles/App.css";
import "./styles/theme.css";
import "./styles/admin.css";
import "./styles/Auth.css";
import App from "./App.jsx";

// Apply saved theme (dark/light) before React mounts so CSS selectors take effect
try {
  const saved = localStorage.getItem("employee-tracker-theme");
  if (saved) {
    document.documentElement.dataset.theme = saved;
  } else {
    document.documentElement.dataset.theme = "dark";
  }
} catch (e) {
  // ignore in non-browser contexts
}

// Application bootstrap: mount the root React component into the page.
createRoot(document.getElementById("root")).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
