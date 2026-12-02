-- ─────────────────────────────────────────────────────────────
-- TechPulse schema (Postgres)
--
-- Idempotent on purpose: the backend runs this on boot (DB_AUTO_MIGRATE,
-- see src/config/db.js), and it can also be applied by hand:
--
--   psql "$DATABASE_URL" -f Backend/src/db/schema.sql
-- ─────────────────────────────────────────────────────────────

-- gen_random_uuid() is built into Postgres 13+; pgcrypto also provides
-- crypt()/gen_salt() for admin password hashing.
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ── Sources: one row per RSS feed / news provider ──
CREATE TABLE IF NOT EXISTS sources (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name        TEXT NOT NULL UNIQUE,
  website_url TEXT,
  rss_url     TEXT,
  logo_url    TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ── Admin users: Campus Pulse portal logins ──
CREATE TABLE IF NOT EXISTS admin_users (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  username      TEXT NOT NULL UNIQUE,
  email         TEXT UNIQUE,
  password_hash TEXT NOT NULL,
  full_name     TEXT,
  role          TEXT NOT NULL DEFAULT 'admin',
  is_active     BOOLEAN NOT NULL DEFAULT TRUE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ── Stories: a headline, with one or more articles behind it ──
CREATE TABLE IF NOT EXISTS stories (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title         TEXT NOT NULL,
  slug          TEXT NOT NULL UNIQUE,
  category      TEXT NOT NULL DEFAULT 'technology',
  main_image    TEXT,
  sources_count INTEGER NOT NULL DEFAULT 0,
  -- Publication time of the article that created the story. The feed orders
  -- and paginates on this, so it is indexed; created_at is ingest time and
  -- drifts from it.
  published_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ── Articles: the individual source items under a story ──
CREATE TABLE IF NOT EXISTS articles (
  id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  story_id               UUID REFERENCES stories(id) ON DELETE CASCADE,
  title                  TEXT NOT NULL,
  description            TEXT,
  content                TEXT,
  -- UNIQUE is what makes ingest idempotent: re-running the worker over the
  -- same feeds inserts nothing new.
  url                    TEXT NOT NULL UNIQUE,
  source_name            TEXT,
  image_url              TEXT,
  published_by_admin_id  UUID REFERENCES admin_users(id) ON DELETE SET NULL,
  published_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at             TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE articles ADD COLUMN IF NOT EXISTS content TEXT;

-- ── Digest subscribers ──
-- Everyone who signed up for the 7 AM email. Addresses only ever arrive from
-- a verified Google ID token (see services/googleAuth.js), and are stored
-- lowercased so the UNIQUE constraint is effectively case-insensitive.
CREATE TABLE IF NOT EXISTS subscribers (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email           TEXT NOT NULL UNIQUE,
  name            TEXT,
  -- Google's stable account id ('sub'). Survives an address change and
  -- identifies the account even if the email is later reused.
  google_sub      TEXT,
  -- Unsubscribing flips this rather than deleting the row, so a later
  -- re-subscribe keeps the original signup date.
  is_active       BOOLEAN NOT NULL DEFAULT TRUE,
  subscribed_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  unsubscribed_at TIMESTAMPTZ
);

-- The digest's only query: every active address.
CREATE INDEX IF NOT EXISTS subscribers_active_idx
  ON subscribers (email) WHERE is_active;

-- ── Story clicks: one row per outbound click, aggregated for trending ──
CREATE TABLE IF NOT EXISTS story_clicks (
  id         BIGSERIAL PRIMARY KEY,
  story_id   UUID REFERENCES stories(id) ON DELETE CASCADE,
  clicked_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ── Indexes ──
-- Feed pagination: ORDER BY published_at DESC with an optional category filter.
CREATE INDEX IF NOT EXISTS stories_published_at_idx
  ON stories (published_at DESC);
CREATE INDEX IF NOT EXISTS stories_category_published_at_idx
  ON stories (category, published_at DESC);
CREATE INDEX IF NOT EXISTS stories_created_at_idx
  ON stories (created_at DESC);

-- Article lookups by story (feed hydration) and by source (per-source pages).
CREATE INDEX IF NOT EXISTS articles_story_id_idx ON articles (story_id);
CREATE INDEX IF NOT EXISTS articles_published_at_idx
  ON articles (published_at DESC);
CREATE INDEX IF NOT EXISTS articles_source_name_idx ON articles (source_name);
CREATE INDEX IF NOT EXISTS articles_admin_idx
  ON articles (published_by_admin_id, published_at DESC);

-- Trending: clicks within the last N days, grouped by story.
CREATE INDEX IF NOT EXISTS story_clicks_clicked_at_idx
  ON story_clicks (clicked_at DESC);
CREATE INDEX IF NOT EXISTS story_clicks_story_id_idx ON story_clicks (story_id);

-- Search: case-insensitive title matching (ILIKE '%term%'). A trigram index
-- is what makes a leading-wildcard match use an index instead of a seq scan.
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX IF NOT EXISTS stories_title_trgm_idx
  ON stories USING GIN (title gin_trgm_ops);

-- ── updated_at maintenance ──
CREATE OR REPLACE FUNCTION set_updated_at() RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS stories_set_updated_at ON stories;
CREATE TRIGGER stories_set_updated_at
  BEFORE UPDATE ON stories
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ── Helpers ──

-- Recount how many distinct sources back a story. Called after ingest links
-- new articles to an existing story.
CREATE OR REPLACE FUNCTION refresh_story_sources_count(target_story_id UUID)
RETURNS VOID AS $$
BEGIN
  UPDATE stories
     SET sources_count = (
           SELECT COUNT(DISTINCT source_name)
             FROM articles
            WHERE story_id = target_story_id
              AND source_name IS NOT NULL
         )
   WHERE id = target_story_id;
END;
$$ LANGUAGE plpgsql;

-- Create or update an admin login, hashing the password with bcrypt.
-- Usage:
--   SELECT upsert_admin_user('crisprisbest', 'admin@example.com', 'secret', 'Full Name');
CREATE OR REPLACE FUNCTION upsert_admin_user(
  p_username  TEXT,
  p_email     TEXT,
  p_password  TEXT,
  p_full_name TEXT DEFAULT NULL
) RETURNS UUID AS $$
DECLARE
  v_id UUID;
BEGIN
  INSERT INTO admin_users (username, email, password_hash, full_name)
  VALUES (
    lower(trim(p_username)),
    lower(nullif(trim(p_email), '')),
    crypt(p_password, gen_salt('bf', 10)),
    p_full_name
  )
  ON CONFLICT (username) DO UPDATE
    SET email         = EXCLUDED.email,
        password_hash = EXCLUDED.password_hash,
        full_name     = COALESCE(EXCLUDED.full_name, admin_users.full_name),
        is_active     = TRUE
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$$ LANGUAGE plpgsql;
