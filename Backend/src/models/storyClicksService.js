const { rows, one, isDatabaseReady } = require("../config/db");
const { fallbackStore } = require("./fallbackStore");

/** Record a click event for a story. */
async function recordClick(storyId) {
  const fallbackId = fallbackStore.recordClick(storyId);

  if (!(await isDatabaseReady())) {
    return fallbackId;
  }

  try {
    const inserted = await one(
      `INSERT INTO story_clicks (story_id) VALUES ($1) RETURNING id`,
      [storyId],
    );

    return inserted ? inserted.id : fallbackId;
  } catch (err) {
    console.error("[Clicks] Insert failed:", err.message || err);
    return fallbackId;
  }
}

/** Get the click count for a story. */
async function getClickCount(storyId) {
  if (await isDatabaseReady()) {
    try {
      const row = await one(
        `SELECT COUNT(*)::int AS count FROM story_clicks WHERE story_id = $1`,
        [storyId],
      );

      if (row && Number.isFinite(row.count)) return row.count;
    } catch (err) {
      console.error("[Clicks] Count failed:", err.message || err);
    }
  }

  return fallbackStore.getClickCount(storyId);
}

/** Get the top clicked stories in the last N days. */
async function getTopClickedStories(days = 7, limit = 10) {
  if (await isDatabaseReady()) {
    try {
      // Aggregating in SQL instead of pulling every click row back and
      // counting in JS - a popular story can have thousands of rows.
      const data = await rows(
        `SELECT story_id, COUNT(*)::int AS click_count
           FROM story_clicks
          WHERE clicked_at >= now() - ($1 || ' days')::interval
            AND story_id IS NOT NULL
          GROUP BY story_id
          ORDER BY click_count DESC
          LIMIT $2`,
        [String(days), limit],
      );

      if (data.length > 0) return data;
    } catch (err) {
      console.error("[Clicks] Top-clicked query failed:", err.message || err);
    }
  }

  const trendingStories = fallbackStore.getTrendingStories(days, limit);
  return trendingStories.map((s) => ({
    story_id: s.id,
    click_count: s.click_count || 0,
  }));
}

module.exports = {
  recordClick,
  getClickCount,
  getTopClickedStories,
};
