const { rows, one, isDatabaseReady } = require("../config/db");
const { fallbackStore } = require("./fallbackStore");

const ARTICLE_SUMMARY_COLUMNS =
  "id, story_id, title, description, url, source_name, image_url, published_at, created_at, published_by_admin_id";

function withoutContent(article) {
  if (!article) return article;
  const { content, ...summary } = article;
  return summary;
}

/**
 * Insert an article if its URL is unique.
 * Returns the article ID on success, null on duplicate.
 */
async function insertArticle(article, storyId) {
  const fallbackId = fallbackStore.insertArticle(article, storyId);

  if (!(await isDatabaseReady())) {
    return fallbackId;
  }

  try {
    const { title, description, url, source_name, image_url, published_at } =
      article;

    // ON CONFLICT DO NOTHING makes the uniqueness check and the insert one
    // atomic step - a concurrent ingest run cannot slip a duplicate between
    // a separate SELECT and INSERT.
    const inserted = await one(
      `INSERT INTO articles
              (story_id, title, description, url, source_name, image_url, published_at)
       VALUES ($1, $2, $3, $4, $5, $6, COALESCE($7, now()))
       ON CONFLICT (url) DO NOTHING
       RETURNING id`,
      [
        storyId,
        title,
        description || null,
        url,
        source_name || null,
        image_url || null,
        published_at || null,
      ],
    );

    return inserted ? inserted.id : null; // null = duplicate URL
  } catch (err) {
    console.error("[Articles] Insert failed:", err.message || err);
    return fallbackId;
  }
}

/** Get a single article by ID. */
async function getArticleById(articleId) {
  if (!(await isDatabaseReady())) {
    return withoutContent(fallbackStore.getArticleById(articleId));
  }

  try {
    const article = await one(`SELECT ${ARTICLE_SUMMARY_COLUMNS} FROM articles WHERE id = $1`, [
      articleId,
    ]);
    return article || withoutContent(fallbackStore.getArticleById(articleId));
  } catch (err) {
    // An invalid UUID is a 404, not a 500 - it simply matches nothing.
    return withoutContent(fallbackStore.getArticleById(articleId));
  }
}

/** Get articles for a story. */
async function getArticlesByStoryId(
  storyId,
  limit = 50,
  offset = 0,
  { includeContent = true } = {},
) {
  if (await isDatabaseReady()) {
    try {
      const columns = includeContent ? "*" : ARTICLE_SUMMARY_COLUMNS;
      const data = await rows(
        `SELECT ${columns} FROM articles
          WHERE story_id = $1
          ORDER BY published_at DESC
          LIMIT $2 OFFSET $3`,
        [storyId, limit, offset],
      );

      if (data.length > 0) return data;
    } catch (err) {
      console.error("[Articles] Story lookup failed:", err.message || err);
    }
  }

  const fallbackArticles = fallbackStore.getArticlesByStoryId(storyId, limit, offset);
  return includeContent
    ? fallbackArticles
    : fallbackArticles.map(withoutContent);
}

/** Get recent articles across all stories. */
async function getRecentArticles(limit = 50, offset = 0) {
  if (await isDatabaseReady()) {
    try {
      const data = await rows(
        `SELECT ${ARTICLE_SUMMARY_COLUMNS} FROM articles
          ORDER BY published_at DESC
          LIMIT $1 OFFSET $2`,
        [limit, offset],
      );

      if (data.length > 0) return data;
    } catch (err) {
      console.error("[Articles] Recent lookup failed:", err.message || err);
    }
  }

  return fallbackStore.getRecentArticles(limit, offset).map(withoutContent);
}

/** Get articles by source name. */
async function getArticlesBySource(sourceName, limit = 50, offset = 0) {
  if (await isDatabaseReady()) {
    try {
      const data = await rows(
        `SELECT ${ARTICLE_SUMMARY_COLUMNS} FROM articles
          WHERE source_name = $1
          ORDER BY published_at DESC
          LIMIT $2 OFFSET $3`,
        [sourceName, limit, offset],
      );

      if (data.length > 0) return data;
    } catch (err) {
      console.error("[Articles] Source lookup failed:", err.message || err);
    }
  }

  return fallbackStore.getArticlesBySource(sourceName, limit, offset).map(withoutContent);
}

module.exports = {
  insertArticle,
  getArticleById,
  getArticlesByStoryId,
  getRecentArticles,
  getArticlesBySource,
};
