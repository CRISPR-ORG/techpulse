const dns = require("dns");
const fs = require("fs");
const path = require("path");
const express = require("express");
const cors = require("cors");
require("./config/env");

dns.setDefaultResultOrder("ipv4first");

const apiRoutes = require("./routes");

const app = express();

/**
 * In production the frontend is served from the same domain as `/api`,
 * so requests are same-origin and need no CORS headers at all. CORS exists
 * purely for local development, where Vite runs on :5173 and the API on :3000.
 *
 * Set CORS_ORIGINS (comma-separated) to allow specific origins in production.
 * Auth travels in the Authorization header rather than cookies, so no
 * credentialed-origin handling is required.
 */
function buildCorsOptions() {
  const configured = String(process.env.CORS_ORIGINS || "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

  if (configured.length > 0) {
    return { origin: configured };
  }

  if (process.env.NODE_ENV === "production") {
    // Same-origin in production: reflect nothing, allow same-origin requests
    // (which browsers send without an Origin header for navigations, and
    // which do not require CORS headers for XHR to the same host).
    return { origin: false };
  }

  const devOrigins = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:4173",
  ];

  return { origin: devOrigins };
}

app.use(cors(buildCorsOptions()));
app.use(express.json({ limit: "6mb" }));

app.use("/api", apiRoutes);

app.get("/api", (req, res) => {
  res.json({ message: "TechPulse API is running" });
});

// Serve the built frontend when available.
const FRONTEND_DIST = path.join(__dirname, "../../frontend/dist");

if (fs.existsSync(FRONTEND_DIST)) {
  app.use(express.static(FRONTEND_DIST));

  // SPA fallback: any non-API GET resolves to index.html so client-side
  // routes (e.g. a refresh on /news) work.
  app.get(/^\/(?!api(?:\/|$)).*/, (req, res) => {
    res.sendFile(path.join(FRONTEND_DIST, "index.html"));
  });
} else {
  // Local development without a frontend build - the Vite dev server on
  // :5173 serves the site instead.
  app.get("/", (req, res) => {
    res.json({ message: "TechPulse API is running" });
  });
}

app.use((req, res) => {
  res.status(404).json({ error: `No API route for ${req.method} ${req.path}` });
});

module.exports = app;
