const jwt = require("jsonwebtoken");
const { adminService, storiesService } = require("../models");
const { deleteByPattern } = require("../services/cache/cacheService");
const { JWT_SECRET } = require("../middleware/adminAuth");
const { runDailyDigest } = require("../jobs/dailyDigest");

const CAMPUS_PULSE_CATEGORY = "campus-pulse";
const ADMIN_POST_CATEGORIES = new Set([CAMPUS_PULSE_CATEGORY, "fests", "clubs"]);

function toPositiveInt(value, fallback) {
  const parsed = Number.parseInt(value, 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

function toNonNegativeInt(value, fallback) {
  const parsed = Number.parseInt(value, 10);
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : fallback;
}

function normalizeText(value) {
  return String(value || "").trim();
}

function normalizeOptionalText(value) {
  const normalized = normalizeText(value);
  return normalized.length > 0 ? normalized : null;
}

function isValidHttpUrl(url) {
  return /^https?:\/\//i.test(url);
}

function buildAdminResponse(admin, fallbackUsername = null) {
  return {
    id: admin.admin_id || admin.id,
    username: admin.username || fallbackUsername,
    email: admin.email || null,
    role: admin.role || "admin",
  };
}

async function invalidateNewsCache(storyId, articleId) {
  await Promise.allSettled([
    deleteByPattern("stories:*"),
    deleteByPattern("trending:*"),
    deleteByPattern("search:*"),
    deleteByPattern(`story_articles:${storyId}:*`),
    deleteByPattern(`article:${articleId}`),
  ]);
}

async function adminLogin(req, res) {
  try {
    const username = normalizeText(req.body.username).toLowerCase();
    const password = String(req.body.password || "");

    if (!username || !password) {
      return res
        .status(400)
        .json({ error: "username and password are required" });
    }

    const admin = await adminService.verifyAdminLogin(username, password);
    if (!admin) {
      return res.status(401).json({ error: "Invalid credentials" });
    }

    const adminPayload = buildAdminResponse(admin, username);
    const token = jwt.sign(
      {
        adminId: adminPayload.id,
        username: adminPayload.username,
        email: adminPayload.email,
        role: adminPayload.role,
        authSource: admin.auth_source || "database",
      },
      JWT_SECRET,
      { expiresIn: process.env.ADMIN_JWT_EXPIRES_IN || "12h" },
    );

    return res.json({
      token,
      admin: adminPayload,
    });
  } catch (err) {
    return res.status(500).json({ error: "Server error" });
  }
}

async function getAdminMe(req, res) {
  try {
    const admin = await adminService.getAdminById(req.admin.adminId);
    if (admin && admin.is_active !== false) {
      return res.json(buildAdminResponse(admin, req.admin.username || null));
    }

    if (req.admin.authSource === "env") {
      return res.json({
        id: req.admin.adminId,
        username: req.admin.username || null,
        email: req.admin.email || null,
        role: req.admin.role || "admin",
      });
    }

    return res.status(404).json({ error: "Admin not found" });
  } catch (err) {
    return res.status(500).json({ error: "Server error" });
  }
}

async function publishAdminNews(req, res) {
  try {
    const title = normalizeText(req.body.title);
    const description = normalizeText(req.body.description);
    const category = normalizeText(req.body.category || CAMPUS_PULSE_CATEGORY).toLowerCase();
    const sourceUrl = normalizeOptionalText(req.body.url);
    const content = normalizeText(req.body.content);
    const sourceName =
      normalizeOptionalText(req.body.sourceName) || "Campus Pulse Admin";
    const imageUrl = normalizeOptionalText(req.body.imageUrl);
    const mainImage = imageUrl;
    const publishedAtInput = normalizeOptionalText(req.body.publishedAt);

    if (!title || !description || !content) {
      return res.status(400).json({
        error: "title, summary and content are required",
      });
    }

    if (!ADMIN_POST_CATEGORIES.has(category)) {
      return res.status(400).json({ error: "category must be campus-pulse, fests, or clubs" });
    }

    if (description.length > 1200) {
      return res.status(400).json({ error: "summary must be 1200 characters or less" });
    }

    if (content.length > 2.5 * 1024 * 1024) {
      return res.status(413).json({ error: "Post content exceeds the 2.5 MB limit" });
    }

    if (sourceUrl && !isValidHttpUrl(sourceUrl)) {
      return res
        .status(400)
        .json({ error: "source URL must start with http:// or https://" });
    }

    if (
      imageUrl &&
      !isValidHttpUrl(imageUrl) &&
      !/^data:image\/(?:webp|png|jpe?g|gif);base64,[a-z0-9+/=]+$/i.test(imageUrl)
    ) {
      return res.status(400).json({ error: "cover image must be an http(s) URL or image upload" });
    }

    if (imageUrl?.startsWith("data:") && imageUrl.length > 1.5 * 1024 * 1024) {
      return res.status(413).json({ error: "Compressed cover image exceeds the 1.5 MB limit" });
    }

    let publishedAt = null;
    if (publishedAtInput) {
      const timestamp = Date.parse(publishedAtInput);
      if (Number.isNaN(timestamp)) {
        return res
          .status(400)
          .json({ error: "publishedAt must be a valid date" });
      }
      publishedAt = new Date(timestamp).toISOString();
    }

    const storyMainImage = imageUrl?.startsWith("data:") ? null : mainImage;
    const storyId = await storiesService.getOrCreateStory(
      title,
      category,
      storyMainImage,
    );
    if (!storyId) {
      return res.status(500).json({ error: "Unable to create story" });
    }

    const url = sourceUrl || `https://techpulse.local/campus-pulse/${storyId}`;

    const article = await adminService.createManualArticle(
      req.admin.adminId,
      storyId,
      title,
      description,
      url,
      sourceName,
      imageUrl,
      publishedAt,
      content,
      category,
    );

    if (!article) {
      // The story row was created before the article, so drop it again —
      // otherwise a rejected publish leaves an empty entry in Campus Pulse.
      await storiesService.deleteStoryIfEmpty(storyId, title, category);

      return res
        .status(409)
        .json({ error: "Unable to publish news. URL may already exist." });
    }

    await storiesService.updateStorySourcesCount(storyId);
    await invalidateNewsCache(storyId, article.id);

    return res.status(201).json({
      message: "News published successfully",
      category,
      storyId,
      article,
    });
  } catch (err) {
    return res.status(500).json({ error: "Server error" });
  }
}

async function getMyPublishedNews(req, res) {
  try {
    const limit = toPositiveInt(req.query.limit, 20);
    const offset = toNonNegativeInt(req.query.offset, 0);

    const articles = await adminService.getAdminPublishedArticles(
      req.admin.adminId,
      limit,
      offset,
    );

    return res.json(articles.map(({ content, ...article }) => article));
  } catch (err) {
    return res.status(500).json({ error: "Server error" });
  }
}

async function deleteMyPublishedNews(req, res) {
  try {
    const article = await adminService.deleteAdminArticle(
      req.params.articleId,
      req.admin.adminId,
    );
    if (!article) {
      return res.status(404).json({ error: "Published post not found" });
    }

    await storiesService.deleteStoryIfEmpty(
      article.story_id,
      article.title,
      article.category || CAMPUS_PULSE_CATEGORY,
    );
    await storiesService.updateStorySourcesCount(article.story_id);
    await invalidateNewsCache(article.story_id, article.id || req.params.articleId);

    return res.json({ message: "Published post deleted" });
  } catch (err) {
    return res.status(500).json({ error: "Unable to delete published post" });
  }
}

/**
 * Send the daily digest on demand. `?dryRun=true` renders the email and
 * returns it without sending, which is the safe way to preview content.
 */
async function sendDigestNow(req, res) {
  try {
    const dryRun = String(req.query.dryRun || "") === "true";
    const result = await runDailyDigest({ dryRun });

    if (!result.ok) {
      return res.status(502).json({
        error: result.error || "Digest send failed",
        storyCount: result.count ?? 0,
      });
    }

    return res.json({
      message: dryRun ? "Digest preview generated" : "Digest sent",
      storyCount: result.count ?? 0,
      subject: result.subject,
      emailId: result.id || null,
      ...(dryRun ? {} : { recipientCount: result.recipientCount ?? 0 }),
      ...(dryRun ? { html: result.html, text: result.text } : {}),
    });
  } catch (err) {
    return res.status(500).json({ error: "Server error" });
  }
}

module.exports = {
  adminLogin,
  sendDigestNow,
  getAdminMe,
  publishAdminNews,
  getMyPublishedNews,
  deleteMyPublishedNews,
};
