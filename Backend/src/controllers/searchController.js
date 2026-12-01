const { rows, isDatabaseReady } = require("../config/db");
const { fallbackStore } = require("../models/fallbackStore");
const { getJSON, setJSON } = require("../services/cache/cacheService");
const { cacheKeys, CACHE_TTL } = require("../services/cache/cacheKeys");

async function searchStories(req, res) {
  try {
    const { q } = req.query;
    if (!q) return res.status(400).json({ error: "Query param q is required" });

    const normalizedQuery = String(q).trim();
    const key = cacheKeys.search({ q: normalizedQuery });
    const cached = await getJSON(key);
    if (cached !== null) {
      return res.json(cached);
    }

    let payload = [];
    const ready = await isDatabaseReady();

    if (ready) {
      try {
        // The query text is bound as a parameter, not interpolated: a title
        // search must never be able to alter the statement. `%` and `_` are
        // escaped so a search for them matches literally.
        const pattern = `%${normalizedQuery.replace(/[\\%_]/g, "\\$&")}%`;

        const data = await rows(
          `SELECT * FROM stories
            WHERE title ILIKE $1 ESCAPE '\\'
            ORDER BY published_at DESC
            LIMIT 100`,
          [pattern],
        );

        if (data.length > 0) payload = data;
      } catch (err) {
        console.error("[Search] Query failed:", err.message || err);
      }
    }

    if (payload.length === 0) {
      payload = fallbackStore.searchStories(normalizedQuery);
    }

    await setJSON(key, payload, CACHE_TTL.SEARCH);
    res.json(payload);
  } catch (err) {
    res.status(500).json({ error: "Server error" });
  }
}

module.exports = {
  searchStories,
};
