const { rows, one, isDatabaseReady } = require("../config/db");
const { fallbackStore } = require("./fallbackStore");

/** Get or create a source by name. */
async function getOrCreateSource(
  name,
  websiteUrl = null,
  rssUrl = null,
  logoUrl = null,
) {
  const fallbackId = fallbackStore.getOrCreateSource(
    name,
    websiteUrl,
    rssUrl,
    logoUrl,
  );

  if (!(await isDatabaseReady())) {
    return fallbackId;
  }

  try {
    // One statement instead of SELECT-then-INSERT: concurrent seeding runs
    // can't race each other into a duplicate-key error, and the row's id
    // comes back either way.
    const source = await one(
      `INSERT INTO sources (name, website_url, rss_url, logo_url)
            VALUES ($1, $2, $3, $4)
       ON CONFLICT (name) DO UPDATE
            SET website_url = COALESCE(EXCLUDED.website_url, sources.website_url),
                rss_url     = COALESCE(EXCLUDED.rss_url, sources.rss_url),
                logo_url    = COALESCE(EXCLUDED.logo_url, sources.logo_url)
       RETURNING id`,
      [name, websiteUrl, rssUrl, logoUrl],
    );

    return source ? source.id : fallbackId;
  } catch (err) {
    console.error("[Sources] Upsert failed:", err.message || err);
    return fallbackId;
  }
}

/** Get all sources. */
async function getAllSources() {
  if (!(await isDatabaseReady())) {
    return fallbackStore.getAllSources();
  }

  try {
    const data = await rows(`SELECT * FROM sources ORDER BY name ASC`);
    return data.length > 0 ? data : fallbackStore.getAllSources();
  } catch (err) {
    console.error("[Sources] Fetch failed:", err.message || err);
    return fallbackStore.getAllSources();
  }
}

/** Seed sources from the RSS feed list. */
async function seedRssSources(rssSources) {
  const results = [];

  for (const source of rssSources) {
    const sourceId = await getOrCreateSource(
      source.name,
      null, // website_url
      source.url, // rss_url
      null, // logo_url
    );

    if (sourceId) {
      results.push({ name: source.name, id: sourceId });
    }
  }

  return results;
}

module.exports = {
  getOrCreateSource,
  getAllSources,
  seedRssSources,
};
