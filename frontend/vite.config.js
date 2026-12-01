import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      "/api": {
        // 127.0.0.1 rather than "localhost": on Node 17+ "localhost" can
        // resolve to ::1 first, and if the API is bound IPv4-only the proxy
        // fails with ECONNREFUSED even though the server is running.
        target: "http://127.0.0.1:3000",
        changeOrigin: true,
      },
    },
  },
});
