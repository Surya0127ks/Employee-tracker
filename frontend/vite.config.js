import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  base: "./",
  server: {
    host: "127.0.0.1",
    proxy: {
      "/auth": "http://127.0.0.1:8010",
      "/tracking": "http://127.0.0.1:8010",
      "/screenshots": "http://127.0.0.1:8010",
      "/admin": "http://127.0.0.1:8010",
      "/health": "http://127.0.0.1:8010",
    },
  },
});
