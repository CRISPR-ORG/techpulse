const path = require("path");

/**
 * Environment loading, done once and independently of the process's cwd.
 *
 * `require("dotenv").config()` with no arguments resolves ".env" against
 * `process.cwd()`, so the backend only picked up its own `Backend/.env` when
 * it happened to be started from inside `Backend/`. Running it from the repo
 * root - `node Backend/server.js`, which is the natural thing to type and
 * what the Docker image did - loaded zero variables, so DATABASE_URL and
 * GOOGLE_CLIENT_ID were silently absent: the API fell back to the on-disk
 * store and Google sign-in answered 503.
 *
 * Anchoring the path to this file instead makes the location of the env file
 * a property of the project rather than of how the process was launched.
 *
 * On Vercel and in Docker no .env file is present at all; dotenv simply finds
 * nothing and the platform's own variables are used, which is correct.
 */

const BACKEND_ROOT = path.join(__dirname, "..", "..");
const PROJECT_ROOT = path.join(BACKEND_ROOT, "..");

require("dotenv").config({
  // The repository-root `.env.local` is gitignored and is the preferred local
  // location for server-only keys shared by the app. Backend-local env files
  // remain supported for existing deployments and developer setups.
  // Earlier files take precedence when the same key appears more than once.
  path: [
    path.join(PROJECT_ROOT, ".env.local"),
    path.join(BACKEND_ROOT, ".env.local"),
    path.join(BACKEND_ROOT, ".env"),
  ],
  quiet: true,
});

module.exports = { BACKEND_ROOT, PROJECT_ROOT };
