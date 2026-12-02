const crypto = require("crypto");
const { rows, one, query, isDatabaseReady } = require("../config/db");
const { fallbackStore } = require("./fallbackStore");
const { isTechArticle } = require("../services/utils/techFilter");

function isTechStory(story) {
  if (!story) return false;
  const category = String(story.category || "").toLowerCase();
  if (["fests", "clubs"].includes(category)) return false;
  if (category === "campus-pulse") {
    return true;
  }
  return isTechArticle(story);
}

function sortByNewestFirst(stories = []) {
  return [...stories].sort((a, b) => storyTimestamp(b) - storyTimestamp(a));
}

/**
 * The feed shows each story's article publication time, so ordering has to use
 * that same value. `created_at` is ingest time, which drifts from publication
 * time and would let an older story surface above a newer one.
 */
function storyTimestamp(story) {
  const value = Date.parse(
    story?.effective_published_at || story?.created_at || story?.updated_at || "",
  );
  return Number.isNaN(value) ? 0 : value;
}

/**
 * Stamp each story with its newest article's published_at.
 * One grouped query for the whole scanned window, not one per story.
 */
async function attachRecency(stories) {
  if (!Array.isArray(stories) || stories.length === 0) return stories;

  const recency = fallbackStore.getStoryRecencyMap();

  if (await isDatabaseReady()) {
    try {
      const ids = stories.map((story) => story.id);
      const result = await rows(
        `SELECT story_id, MAX(published_at) AS published_at
           FROM articles
          WHERE story_id = ANY($1::uuid[])
          GROUP BY story_id`,
        [ids],
      );

      for (const row of result) {
        const at = Date.parse(row.published_at || "");
        if (Number.isNaN(at)) continue;

        const current = recency.get(row.story_id);
        if (current === undefined || at > current) {
          recency.set(row.story_id, at);
        }
      }
    } catch {
      // Keep whatever recency the local store already provided.
    }
  }

  return stories.map((story) => {
    const at = recency.get(story.id);
    return {
      ...story,
      effective_published_at: at
        ? new Date(at).toISOString()
        : story.created_at || null,
    };
  });
}

/**
 * `stories.slug` is UNIQUE, and two different titles can reduce to the same
 * base slug ("Rust 2.0 released!" and "Rust 2.0 released?"), as can the same
 * title filed under two categories. A short hash of category + title keeps
 * those apart; deriving it from the content rather than at random keeps it
 * stable, so the same story resolves to the same slug on every call.
 */
function buildSlug(title, category) {
  const base = String(title || "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);

  const hash = crypto
    .createHash("sha1")
    .update(`${category || ""}::${title || ""}`)
    .digest("hex")
    .slice(0, 8);

  return base ? `${base}-${hash}` : `story-${hash}`;
}

/**
 * Create or retrieve a story by title and category.
 * Returns story ID for article linking.
 */
async function getOrCreateStory(title, category = "technology", mainImage = null) {
  const fallbackId = fallbackStore.getOrCreateStory(title, category, mainImage);

  if (!(await isDatabaseReady())) {
    return fallbackId;
  }

  try {
    const existing = await one(
      `SELECT id FROM stories WHERE title = $1 AND category = $2 LIMIT 1`,
      [title, category],
    );

    if (existing) return existing.id;

    // ON CONFLICT covers the race where a concurrent call inserted the same
    // story between the SELECT above and this INSERT: the slug is derived
    // from category + title, so a conflict is the very same story and its id
    // is what the caller wants back.
    const created = await one(
      `INSERT INTO stories (title, slug, category, main_image, sources_count)
            VALUES ($1, $2, $3, $4, 0)
       ON CONFLICT (slug) DO UPDATE SET title = EXCLUDED.title
         RETURNING id`,
      [title, buildSlug(title, category), category, mainImage],
    );

    return created ? created.id : fallbackId;
  } catch (err) {
    console.error("[Stories] getOrCreateStory failed:", err.message || err);
    return fallbackId;
  }
}

// When the local store is serving, the tech filter runs in JS, so a page has
// to be filled by scanning a window of recent stories and paginating the
// survivors. Paginating first would hand back a short page (20 rows in, ~13
// tech stories out) and make the caller believe it had reached the feed's end.
const MAX_STORY_SCAN = 1000;

/** Category filter shared by the feed queries. */
function categoryClause(category, paramIndex) {
  return category
    ? { sql: `category = $${paramIndex}`, params: [category] }
    : { sql: `category NOT IN ('campus-pulse', 'fests', 'clubs')`, params: [] };
}

/**
 * Ordered page of stories straight from the database.
 *
 * Ingest already decides what counts as tech, so nothing needs filtering
 * afterwards and the feed is a plain indexed ORDER BY / LIMIT / OFFSET - no
 * scan ceiling, so the feed can be paged through indefinitely.
 */
async function getStoriesFromDatabase(category, limit, offset) {
  const where = categoryClause(category, 1);
  const params = [...where.params, limit, offset];

  try {
    return await rows(
      `SELECT * FROM stories
        WHERE ${where.sql}
        ORDER BY published_at DESC
        LIMIT $${where.params.length + 1} OFFSET $${where.params.length + 2}`,
      params,
    );
  } catch (err) {
    console.error("[Stories] Feed query failed:", err.message || err);
    return null;
  }
}

async function getStories(category = null, limit = 20, offset = 0) {
  const ready = await isDatabaseReady();

  if (ready) {
    const page = await getStoriesFromDatabase(category, limit, offset);

    // An empty page is a real end-of-feed answer, so only fall through when
    // the query itself failed.
    if (page !== null) {
      return page.map((story) => ({
        ...story,
        effective_published_at: story.published_at || story.created_at,
      }));
    }
  }

  // Local store: scan a fixed window and order in JS.
  //
  // The window must be identical for every page. Sizing it from `offset` lets
  // a later page admit stories the earlier pages never considered, and because
  // the sort key (publication time) differs from the scan order (ingest time),
  // those stories resurface mid-feed as duplicates.
  const stories = fallbackStore.getStories(category, MAX_STORY_SCAN, 0);
  const ordered = sortByNewestFirst(await attachRecency(stories));

  if (category === "campus-pulse") {
    return ordered.slice(offset, offset + limit);
  }

  return ordered.filter(isTechStory).slice(offset, offset + limit);
}

/**
 * Count every story available, so callers can show a real total instead of
 * inferring the end of the feed from a short page.
 */
async function countStories(category = null) {
  if (await isDatabaseReady()) {
    try {
      const where = categoryClause(category, 1);
      const row = await one(
        `SELECT COUNT(*)::int AS count FROM stories WHERE ${where.sql}`,
        where.params,
      );

      if (row && Number.isFinite(row.count)) return row.count;
    } catch (err) {
      console.error("[Stories] Count failed:", err.message || err);
    }
  }

  const stories = fallbackStore.getStories(category, MAX_STORY_SCAN, 0);
  if (category === "campus-pulse") return stories.length;
  return stories.filter(isTechStory).length;
}

/**
 * Delete a story that has no articles, in whichever backend holds it.
 * Called when publishing fails after the story row was already created.
 */
async function deleteStoryIfEmpty(storyId, title = null, category = "campus-pulse") {
  if (!storyId) return false;

  const removedLocally =
    fallbackStore.deleteStoryIfEmpty(storyId) ||
    (title ? fallbackStore.deleteStoryIfEmptyByTitle(title, category) : false);

  if (!(await isDatabaseReady())) return removedLocally;

  try {
    const result = await query(
      `DELETE FROM stories s
             WHERE s.id = $1
               AND NOT EXISTS (SELECT 1 FROM articles a WHERE a.story_id = s.id)`,
      [storyId],
    );

    return result.rowCount > 0;
  } catch (err) {
    console.error("[Stories] Empty-story cleanup failed:", err.message || err);
    return removedLocally;
  }
}

/** Recount how many distinct sources back a story. */
async function updateStorySourcesCount(storyId) {
  fallbackStore.updateStorySourcesCount(storyId);

  if (!(await isDatabaseReady())) return true;

  try {
    await query(`SELECT refresh_story_sources_count($1)`, [storyId]);
    return true;
  } catch (err) {
    console.error("[Stories] sources_count refresh failed:", err.message || err);
    return false;
  }
}

/** Get trending stories by clicks in the last N days. */
async function getTrendingStories(days = 7, limit = 10) {
  let stories = [];

  if (await isDatabaseReady()) {
    try {
      stories = await rows(
        `SELECT s.*, COUNT(c.id)::int AS click_count
           FROM story_clicks c
           JOIN stories s ON s.id = c.story_id
          WHERE c.clicked_at >= now() - ($1 || ' days')::interval
          GROUP BY s.id
          ORDER BY click_count DESC, MAX(c.clicked_at) DESC
          LIMIT $2`,
        [String(days), limit],
      );
    } catch (err) {
      console.error("[Stories] Trending query failed:", err.message || err);
      stories = [];
    }
  }

  if (!stories || stories.length === 0) {
    stories = fallbackStore.getTrendingStories(days, limit);
  }

  return stories.filter(isTechStory);
}

module.exports = {
  getOrCreateStory,
  getStories,
  countStories,
  sortByNewestFirst,
  deleteStoryIfEmpty,
  updateStorySourcesCount,
  getTrendingStories,
};
