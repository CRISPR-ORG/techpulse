const { rows, one, query, isDatabaseReady } = require("../config/db");
const { fallbackStore } = require("./fallbackStore");

// Campus Pulse admin credentials. Env vars win so deployments can rotate them
// without a code change; the defaults keep the portal usable out of the box.
const DEFAULT_ADMIN_USERNAME = "crisprisbest";
const DEFAULT_ADMIN_PASSWORD = "youcan'tseeme";

// A stable UUID lets the env-configured admin own articles the same way a
// database-backed admin does, both in Postgres and in the local store.
const ENV_ADMIN_ID = "a0000000-0000-4000-8000-000000000001";

function normalizeIdentifier(value) {
  return String(value || "")
    .trim()
    .toLowerCase();
}

function isUuid(value) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    String(value || ""),
  );
}

function getConfiguredAdmin() {
  const username =
    normalizeIdentifier(process.env.ADMIN_USERNAME) || DEFAULT_ADMIN_USERNAME;
  const email = normalizeIdentifier(process.env.ADMIN_EMAIL);
  const password = process.env.ADMIN_PASSWORD || DEFAULT_ADMIN_PASSWORD;

  if ((!username && !email) || !password) return null;

  return {
    username,
    email,
    password,
    id: process.env.ADMIN_FALLBACK_ID || ENV_ADMIN_ID,
    role: "admin",
  };
}

async function findAdminByIdentifier(identifier) {
  const normalized = normalizeIdentifier(identifier);
  if (!normalized) return null;
  if (!(await isDatabaseReady())) return null;

  try {
    return await one(
      `SELECT id, username, email, role, is_active
         FROM admin_users
        WHERE (username = $1 OR email = $1)
          AND is_active
        LIMIT 1`,
      [normalized],
    );
  } catch (err) {
    console.error("[Admin] Lookup failed:", err.message || err);
    return null;
  }
}

/**
 * Give the env-configured admin a real `admin_users` row.
 *
 * `articles.published_by_admin_id` is a foreign key, so without a row the
 * env admin's posts could not be attributed - the insert would be rejected
 * and the post would only survive in the local store. The stored hash is a
 * random value that nothing can match on purpose: this account authenticates
 * against the env vars, never against the database.
 *
 * Runs once per process, on the first login attempt.
 */
let envAdminPromise = null;

async function ensureEnvAdminRow() {
  const configured = getConfiguredAdmin();
  if (!configured || !isUuid(configured.id)) return;
  if (!(await isDatabaseReady())) return;

  if (!envAdminPromise) {
    envAdminPromise = (async () => {
      try {
        await query(
          `INSERT INTO admin_users (id, username, email, password_hash, role)
                VALUES ($1, $2, $3,
                        crypt(gen_random_uuid()::text, gen_salt('bf', 10)),
                        'admin')
           ON CONFLICT DO NOTHING`,
          [
            configured.id,
            configured.username || "admin",
            configured.email || null,
          ],
        );
      } catch (err) {
        console.error("[Admin] Env admin row setup failed:", err.message || err);
      }
    })();
  }

  return envAdminPromise;
}

/**
 * Verify admin login credentials.
 * Returns admin info if valid, null if invalid.
 *
 * Two sources, in order: an `admin_users` row whose bcrypt `password_hash`
 * matches (hashing stays in Postgres via pgcrypto's `crypt`, so the plaintext
 * is only ever compared inside the database), then the env-configured admin,
 * which keeps the portal reachable before any row exists.
 */
async function verifyAdminLogin(identifier, password) {
  try {
    const normalizedIdentifier = normalizeIdentifier(identifier);
    if (!normalizedIdentifier || !password) return null;

    if (await isDatabaseReady()) {
      try {
        const match = await one(
          `SELECT id, username, email, full_name, role, is_active
             FROM admin_users
            WHERE (username = $1 OR email = $1)
              AND is_active
              AND password_hash = crypt($2, password_hash)
            LIMIT 1`,
          [normalizedIdentifier, password],
        );

        if (match) {
          return { ...match, auth_source: "database" };
        }
      } catch (err) {
        console.error("[Admin] Verify error:", err.message || err);
      }
    }

    const configured = getConfiguredAdmin();
    if (!configured) return null;

    await ensureEnvAdminRow();

    const identifierMatches =
      normalizedIdentifier === configured.username ||
      normalizedIdentifier === configured.email;

    if (!identifierMatches || password !== configured.password) {
      return null;
    }

    const existingAdmin = await findAdminByIdentifier(
      configured.email || configured.username,
    );

    if (existingAdmin) {
      return { ...existingAdmin, auth_source: "env" };
    }

    return {
      id: configured.id,
      username: configured.username || normalizedIdentifier,
      email: configured.email || null,
      role: configured.role,
      is_active: true,
      auth_source: "env",
    };
  } catch (err) {
    console.error("[Admin] Unexpected error:", err);
    return null;
  }
}

/** Get admin by ID. */
async function getAdminById(adminId) {
  if (!isUuid(adminId) || !(await isDatabaseReady())) return null;

  try {
    return await one(
      `SELECT id, username, email, full_name, role, is_active
         FROM admin_users
        WHERE id = $1`,
      [adminId],
    );
  } catch (err) {
    console.error("[Admin] Fetch error:", err.message || err);
    return null;
  }
}

/**
 * Create a manual article by an admin, for a story.
 *
 * The local store is written first: it is the source of truth whenever
 * Postgres is not configured, and it keeps the post on disk across restarts
 * either way.
 */
async function createManualArticle(
  adminId,
  storyId,
  title,
  description,
  url,
  sourceName,
  imageUrl = null,
  publishedAt = null,
  content = null,
  category = "campus-pulse",
) {
  const articleInput = {
    title,
    description,
    content,
    category,
    url,
    source_name: sourceName,
    image_url: imageUrl,
    published_at: publishedAt || new Date().toISOString(),
  };

  const localArticle = fallbackStore.insertAdminArticle(
    articleInput,
    storyId,
    adminId,
  );

  if (!(await isDatabaseReady())) {
    if (!localArticle) {
      console.error("[Admin] Article rejected: URL already published");
    }
    return localArticle;
  }

  try {
    const created = await one(
      `INSERT INTO articles
              (story_id, title, description, content, url, source_name, image_url,
               published_at, published_by_admin_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8,
               -- Resolved through a lookup so a stale or unknown admin id
               -- becomes NULL instead of tripping the foreign key and losing
               -- the whole post.
               (SELECT id FROM admin_users WHERE id = $9))
       ON CONFLICT (url) DO NOTHING
       RETURNING *`,
      [
        storyId,
        articleInput.title,
        articleInput.description,
        articleInput.content,
        articleInput.url,
        articleInput.source_name,
        articleInput.image_url,
        articleInput.published_at,
        isUuid(adminId) ? adminId : null,
      ],
    );

    // No row back means the URL is already published - a real rejection, so
    // the caller gets null and answers 409.
    if (!created) return null;

    return created;
  } catch (err) {
    console.error("[Admin] Article creation error:", err.message || err);
    // The post is still readable from the local store, so do not fail the
    // request just because the database write did not land.
    return localArticle;
  }
}

/**
 * Merge database rows with local-store rows, de-duplicated by URL.
 * Database rows win, so ids stay stable once Postgres is available.
 */
function mergeArticlesByUrl(primary, secondary) {
  const seen = new Set(
    primary.map((article) => String(article.url || "").toLowerCase()),
  );
  const merged = [...primary];

  for (const article of secondary) {
    const key = String(article.url || "").toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    merged.push(article);
  }

  return merged.sort(
    (a, b) => new Date(b.published_at || 0) - new Date(a.published_at || 0),
  );
}

/** Articles published through the admin portal by one admin. */
async function getAdminPublishedArticles(adminId, limit = 20, offset = 0) {
  const localArticles = fallbackStore.getAdminArticles(adminId, limit, offset);

  if (!isUuid(adminId) || !(await isDatabaseReady())) {
    return localArticles;
  }

  try {
    const data = await rows(
      `SELECT a.id, a.story_id, a.title, a.description, a.url, a.source_name,
              a.image_url, a.published_by_admin_id, a.published_at, a.created_at,
              s.category
         FROM articles AS a
         LEFT JOIN stories AS s ON s.id = a.story_id
        WHERE a.published_by_admin_id = $1
        ORDER BY a.published_at DESC
        LIMIT $2 OFFSET $3`,
      [adminId, limit, offset],
    );

    return mergeArticlesByUrl(data, localArticles).slice(0, limit);
  } catch (err) {
    console.error("[Admin] Published articles fetch error:", err.message || err);
    return localArticles;
  }
}

/** Delete one of the signed-in admin's posts, never another admin's row. */
async function deleteAdminArticle(articleId, adminId) {
  if (!isUuid(articleId) || !adminId) return null;

  let deleted = null;
  if (isUuid(adminId) && (await isDatabaseReady())) {
    deleted = await one(
      `DELETE FROM articles AS a
         USING stories AS s
        WHERE a.id = $1
          AND a.published_by_admin_id = $2
          AND s.id = a.story_id
        RETURNING a.id, a.story_id, a.url, a.title, s.category`,
      [articleId, adminId],
    );
  }

  const localArticle = fallbackStore.deleteAdminArticle(
    articleId,
    adminId,
    deleted?.url,
  );
  return deleted || localArticle;
}

module.exports = {
  verifyAdminLogin,
  getAdminById,
  createManualArticle,
  getAdminPublishedArticles,
  deleteAdminArticle,
};
