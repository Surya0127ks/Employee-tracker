import axios from "axios";

// API module: Axios instance for backend communication.
// In browser dev mode, Vite proxy forwards /auth, /tracking etc. to the backend.
// In Electron or production, use the explicit API_BASE_URL.
const isElectron = Boolean(window.electronAPI);
const API = axios.create({
  baseURL:
    import.meta.env.VITE_API_BASE_URL ||
    (isElectron ? "http://127.0.0.1:8010" : ""),
});

// Attach stored auth token from localStorage (if present) to each request.
API.interceptors.request.use((config) => {
  try {
    const token = localStorage.getItem("employee-tracker-auth-token");
    if (token) {
      config.headers = config.headers || {};
      config.headers.Authorization = `Bearer ${token}`;
    }
  } catch (e) {
    // ignore (no localStorage in some environments)
  }
  return config;
});

export default API;
