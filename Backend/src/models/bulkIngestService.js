const crypto = require("crypto");
const { rows, query, isDatabaseReady } = require("../config/db");
const { fallbackStore } = require("./fallbackStore");

// Rows per INSERT. Values travel as arrays bound to a handful of parameters,
// so this is about statement size and memory, not Postgres' parameter limit.
const INSERT_CHUNK = 500;

function chunk(items, size) {
  const out = [];
  for (let i = 0; i < items.length; i += size) {
    out.push(items.slice(i, i + size));
  }
  return out;
}

function slugBase(title) {
  return String(title || "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

/**
 * Slugs carry a hash of the title because `stories.slug` is UNIQUE and two
 * different headlines can reduce to the same base slug. Deriving the suffix
 * from the title (rather than a random value) keeps it stable across runs, so
 * re-ingesting the same story finds the existing row instead of duplicating it.
 */
function buildSlug(title) {
  const hash = crypto
    .createHash("sha1")
    .update(String(title || ""))
    .digest("hex")
    .slice(0, 8);

  const base = slugBase(title);
  return base ? `${base}-${hash}` : `story-${hash}`;
}

function normalizeUrl(url) {
  return String(url || "").trim();
}

/**
 * De-duplicate within the incoming batch before touching the database:
 * feeds overlap heavily, and the same story often arrives from several sources.
 */
function dedupeCandidates(articles) {
  const byUrl = new Map();

  for (const article of articles) {
    const url = normalizeUrl(article.url);
    const title = String(article.title || "").trim();
    if (!url || !title || !article.source_name) continue;

    if (!byUrl.has(url)) {
      byUrl.set(url, { ...article, url, title, slug: buildSlug(title) });
    }
  }

  return [...byUrl.values()];
}

/** URLs already in the database, from the candidate list. */
async function findExistingUrls(urls) {
  const found = new Set();

  try {
    const existing = await rows(
      `SELECT url FROM articles WHERE url = ANY($1::text[])`,
      [urls],
    );

    for (const row of existing) found.add(row.url);
  } catch (err) {
    // A failed lookup means these URLs are unknown, not that they are new.
    // The ON CONFLICT clause on the insert still refuses duplicates, so
    // continuing is safe.
    console.error("[Ingest] URL lookup failed:", err.message || err);
  }

  return found;
}

/** slug -> story id, for slugs that already exist. */
async function findExistingStorySlugs(slugs) {
  const map = new Map();

  try {
    const existing = await rows(
      `SELECT id, slug FROM stories WHERE slug = ANY($1::text[])`,
      [slugs],
    );

    for (const row of existing) map.set(row.slug, row.id);
  } catch (err) {
    console.error("[Ingest] Story lookup failed:", err.message || err);
  }

  return map;
}

/** Insert new stories, returning slug -> id for the rows that landed. */
async function insertStories(storyRows) {
  const map = new Map();

  for (const part of chunk(storyRows, INSERT_CHUNK)) {
    try {
      const created = await rows(
        `INSERT INTO stories
                (title, slug, category, main_image, sources_count, published_at)
         SELECT * FROM UNNEST(
                  $1::text[], $2::text[], $3::text[], $4::text[],
                  $5::int[], $6::timestamptz[])
         ON CONFLICT (slug) DO NOTHING
         RETURNING id, slug`,
        [
          part.map((r) => r.title),
          part.map((r) => r.slug),
          part.map((r) => r.category),
          part.map((r) => r.main_image),
          part.map((r) => r.sources_count),
          part.map((r) => r.published_at),
        ],
      );

      for (const row of created) map.set(row.slug, row.id);
    } catch (err) {
      console.error("[Ingest] Story insert failed:", err.message || err);
    }
  }

  return map;
}

/** Insert articles, skipping URLs a concurrent run already claimed. */
async function insertArticles(articleRows) {
  let inserted = 0;

  for (const part of chunk(articleRows, INSERT_CHUNK)) {
    try {
      const created = await rows(
        `INSERT INTO articles
                (story_id, title, description, url, source_name, image_url, published_at)
         SELECT * FROM UNNEST(
                  $1::uuid[], $2::text[], $3::text[], $4::text[],
                  $5::text[], $6::text[], $7::timestamptz[])
         ON CONFLICT (url) DO NOTHING
         RETURNING id`,
        [
          part.map((r) => r.story_id),
          part.map((r) => r.title),
          part.map((r) => r.description),
          part.map((r) => r.url),
          part.map((r) => r.source_name),
          part.map((r) => r.image_url),
          part.map((r) => r.published_at),
        ],
      );

      inserted += created.length;
    } catch (err) {
      console.error("[Ingest] Article insert failed:", err.message || err);
    }
  }

  return inserted;
}

/**
 * Delete stories created during this run that ended up with no article.
 *
 * A story row has to exist before its article can reference it, so a story is
 * written first and the article second. When the article turns out to be a
 * duplicate (or its insert fails), the story is left behind with nothing to
 * show - and because its published_at is the ingest time, it sorts straight to
 * the top of the feed as an empty card.
 */
async function removeStoriesWithoutArticles(storyIds) {
  if (storyIds.length === 0) return 0;

  try {
    const result = await query(
      `DELETE FROM stories s
             WHERE s.id = ANY($1::uuid[])
               AND NOT EXISTS (SELECT 1 FROM articles a WHERE a.story_id = s.id)`,
      [storyIds],
    );

    return result.rowCount || 0;
  } catch (err) {
    console.error("[Ingest] Orphan cleanup failed:", err.message || err);
    return 0;
  }
}

/**
 * Sweep the whole table for stories with no article and delete them.
 *
 * `removeStoriesWithoutArticles` only covers stories created by the current
 * run. This catches anything left behind by an interrupted run, an older build
 * of the worker, or a failed article insert. Orphans matter out of proportion
 * to their number: their published_at is the ingest time, so they sort to the
 * very top of the feed and are the first cards a reader sees.
 */
async function sweepOrphanStories({ limit = 5000 } = {}) {
  if (!(await isDatabaseReady())) return 0;

  try {
    // Campus Pulse posts are written by hand and may legitimately have no
    // article yet, so they are left alone.
    const result = await query(
      `DELETE FROM stories
             WHERE id IN (
                   SELECT s.id
                     FROM stories s
                    WHERE s.category <> 'campus-pulse'
                      AND NOT EXISTS (
                          SELECT 1 FROM articles a WHERE a.story_id = s.id)
                    LIMIT $1)`,
      [limit],
    );

    return result.rowCount || 0;
  } catch (err) {
    console.error("[Ingest] Orphan sweep failed:", err.message || err);
    return 0;
  }
}

/** Ingest into the local store when Postgres isn't available. */
function ingestLocally(candidates) {
  let inserted = 0;

  for (const article of candidates) {
    const storyId = fallbackStore.getOrCreateStory(
      article.title,
      article.category,
      article.image_url,
    );
    if (!storyId) continue;

    if (fallbackStore.insertArticle(article, storyId)) {
      fallbackStore.updateStorySourcesCount(storyId);
      inserted += 1;
    }
  }

  return {
    candidates: candidates.length,
    inserted,
    skipped: candidates.length - inserted,
    backend: "local",
  };
}

/**
 * Persist a batch of fetched articles.
 *
 * Set-based on purpose: the per-article path costs three round trips each,
 * which at ~200ms per call is over ten minutes for a 1,200-article run. This
 * does the same work in roughly half a dozen queries.
 */
async function ingestArticles(articles) {
  const candidates = dedupeCandidates(articles);

  if (candidates.length === 0) {
    return { candidates: 0, inserted: 0, skipped: 0 };
  }

  if (!(await isDatabaseReady())) {
    return ingestLocally(candidates);
  }

  const existingUrls = await findExistingUrls(candidates.map((a) => a.url));
  const fresh = candidates.filter((a) => !existingUrls.has(a.url));

  if (fresh.length === 0) {
    return {
      candidates: candidates.length,
      inserted: 0,
      skipped: candidates.length,
      backend: "postgres",
    };
  }

  const slugs = [...new Set(fresh.map((a) => a.slug))];
  const slugToStoryId = await findExistingStorySlugs(slugs);

  const newStoryRows = [];
  const seenSlugs = new Set();

  for (const article of fresh) {
    if (slugToStoryId.has(article.slug) || seenSlugs.has(article.slug)) continue;

    seenSlugs.add(article.slug);
    newStoryRows.push({
      title: article.title,
      slug: article.slug,
      category: article.category || "technology",
      main_image: article.image_url || null,
      // Each ingested story starts with the one article that created it.
      sources_count: 1,
      // The feed orders and paginates on this column.
      published_at: article.published_at || new Date().toISOString(),
    });
  }

  const createdStoryIds = [];

  if (newStoryRows.length > 0) {
    const created = await insertStories(newStoryRows);
    for (const [slug, id] of created) {
      slugToStoryId.set(slug, id);
      createdStoryIds.push(id);
    }
  }

  const articleRows = fresh
    .filter((article) => slugToStoryId.has(article.slug))
    .map((article) => ({
      story_id: slugToStoryId.get(article.slug),
      title: article.title,
      description: article.description || null,
      url: article.url,
      source_name: article.source_name,
      image_url: article.image_url || null,
      published_at: article.published_at || new Date().toISOString(),
    }));

  const inserted = await insertArticles(articleRows);
  const orphansRemoved = await removeStoriesWithoutArticles(createdStoryIds);

  return {
    candidates: candidates.length,
    inserted,
    skipped: candidates.length - inserted,
    storiesCreated: createdStoryIds.length - orphansRemoved,
    orphansRemoved,
    backend: "postgres",
  };
}

module.exports = {
  ingestArticles,
  sweepOrphanStories,
  buildSlug,
  dedupeCandidates,
};
