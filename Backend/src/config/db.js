const fs = require("fs");
const path = require("path");
const { Pool } = require("pg");
require("./env");

/**
 * Postgres connection pool.
 *
 * TechPulse stores everything in a plain Postgres database (local, Docker, or
 * any managed Postgres) reached over the `pg` driver. When no connection is
 * configured - or the server is unreachable - every model falls back to the
 * on-disk local store in `models/fallbackStore.js`, so the site still runs.
 */

const SCHEMA_FILE = path.join(__dirname, "../db/schema.sql");
const READY_CACHE_MS = 30000;

function buildPoolConfig() {
  const connectionString = process.env.DATABASE_URL;

  // Managed providers (Neon, Supabase's own Postgres, RDS...) require TLS;
  // a local or Docker-network server does not. PGSSLMODE=require turns it on.
  const ssl =
    process.env.PGSSLMODE === "require" || process.env.DATABASE_SSL === "true"
      ? { rejectUnauthorized: false }
      : undefined;

  if (connectionString) {
    return { connectionString, ssl };
  }

  // Discrete PG* variables, the libpq convention.
  if (process.env.PGHOST || process.env.PGDATABASE) {
    return {
      host: process.env.PGHOST || "localhost",
      port: Number(process.env.PGPORT || 5432),
      user: process.env.PGUSER,
      password: process.env.PGPASSWORD,
      database: process.env.PGDATABASE,
      ssl,
    };
  }

  return null;
}

const poolConfig = buildPoolConfig();
const isDatabaseConfigured = Boolean(poolConfig);

if (!isDatabaseConfigured) {
  console.warn(
    "[DB] No DATABASE_URL (or PGHOST/PGDATABASE). Running with local store.",
  );
}

const pool = isDatabaseConfigured
  ? new Pool({
      ...poolConfig,
      // Serverless invocations are short-lived and each gets its own pool, so
      // a small ceiling avoids exhausting Postgres' connection slots.
      max: Number(process.env.PGPOOL_MAX || 10),
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 10000,
    })
  : null;

if (pool) {
  // An idle client dropped by the server emits here. Without a listener Node
  // treats it as an unhandled 'error' event and kills the process.
  pool.on("error", (err) => {
    console.error("[DB] Idle client error:", err.message || err);
  });
}

/**
 * Run a query. Returns the `pg` result, or throws - callers decide whether a
 * failure means "fall back to the local store" or "surface a 500".
 */
async function query(text, params = []) {
  if (!pool) throw new Error("Database is not configured.");
  return pool.query(text, params);
}

/** Convenience: the rows of a query, or `[]`. */
async function rows(text, params = []) {
  const result = await query(text, params);
  return result.rows || [];
}

/** Convenience: the first row of a query, or `null`. */
async function one(text, params = []) {
  const result = await query(text, params);
  return result.rows?.[0] || null;
}

/**
 * Create the schema if it isn't there yet.
 *
 * `schema.sql` is written to be idempotent (CREATE ... IF NOT EXISTS), so this
 * is safe to run on every boot. Set DB_AUTO_MIGRATE=false to manage the schema
 * yourself (`psql -f Backend/src/db/schema.sql`) instead.
 */
let schemaPromise = null;

async function ensureSchema() {
  if (!pool) return false;
  if (process.env.DB_AUTO_MIGRATE === "false") return false;

  if (!schemaPromise) {
    schemaPromise = (async () => {
      try {
        const sql = fs.readFileSync(SCHEMA_FILE, "utf8");
        await pool.query(sql);
        console.log("[DB] Schema verified.");
        return true;
      } catch (err) {
        console.error("[DB] Schema setup failed:", err.message || err);
        schemaPromise = null; // let a later boot retry
        return false;
      }
    })();
  }

  return schemaPromise;
}

let isReadyCache = null;
let lastCheckTime = 0;

/**
 * Whether the database is reachable and has the expected tables. Cached for
 * 30s so a dead database costs one connection attempt per half minute rather
 * than one per request.
 */
async function isDatabaseReady() {
  if (!pool) return false;

  const now = Date.now();
  if (isReadyCache !== null && now - lastCheckTime < READY_CACHE_MS) {
    return isReadyCache;
  }

  lastCheckTime = now;

  try {
    await pool.query("SELECT 1 FROM stories LIMIT 1");
    if (isReadyCache !== true) console.log("[DB] Connected, tables verified.");
    isReadyCache = true;
    return true;
  } catch (err) {
    // "relation does not exist" just means the schema hasn't been created in
    // this database yet - do that, then re-probe once.
    if (err.code === "42P01" && (await ensureSchema())) {
      try {
        await pool.query("SELECT 1 FROM stories LIMIT 1");
        isReadyCache = true;
        return true;
      } catch (retryErr) {
        console.error("[DB] Still unavailable:", retryErr.message || retryErr);
      }
    } else if (isReadyCache !== false) {
      console.error(
        "[DB] Unavailable, using local store:",
        err.message || err,
      );
    }

    isReadyCache = false;
    return false;
  }
}

/** Close the pool (tests, graceful shutdown). */
async function closePool() {
  if (pool) await pool.end();
}

module.exports = {
  pool,
  query,
  rows,
  one,
  isDatabaseConfigured,
  isDatabaseReady,
  ensureSchema,
  closePool,
};
