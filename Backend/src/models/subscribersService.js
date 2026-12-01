const { rows, one, query, isDatabaseReady } = require("../config/db");

/**
 * Digest subscribers, stored in the `subscribers` table.
 *
 * Addresses only ever come from a verified Google ID token (the subscribe
 * endpoint refuses anything else), so there is no confirmation step and no
 * unverified address can get onto the list.
 */

// Signups come from a verified Google account, so the address has already
// been proven to belong to whoever signed in; this is only a shape check.
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function normalizeEmail(email) {
  return String(email || "").trim().toLowerCase();
}

/**
 * Add a subscriber, or reactivate one who had unsubscribed.
 *
 * @param {string} email     Verified address (see services/googleAuth.js).
 * @param {object} [profile] Optional { name, googleSub } from the token.
 */
async function subscribe(email, profile = {}) {
  const normalized = normalizeEmail(email);
  if (!EMAIL_PATTERN.test(normalized)) {
    return { ok: false, error: "That doesn't look like a valid email address." };
  }

  if (!(await isDatabaseReady())) {
    return {
      ok: false,
      retryable: true,
      error: "Subscriptions are temporarily unavailable. Try again shortly.",
    };
  }

  try {
    // `prior` reads the row as it was before the upsert (a CTE sees the
    // snapshot taken at the start of the statement), which is what tells
    // "already subscribed" apart from "signed up again after leaving".
    const row = await one(
      `WITH prior AS (
            SELECT is_active FROM subscribers WHERE email = $1
       ), upserted AS (
            INSERT INTO subscribers (email, name, google_sub)
                 VALUES ($1, $2, $3)
            ON CONFLICT (email) DO UPDATE
                 SET name            = COALESCE(EXCLUDED.name, subscribers.name),
                     google_sub      = COALESCE(EXCLUDED.google_sub, subscribers.google_sub),
                     is_active       = TRUE,
                     unsubscribed_at = NULL,
                     -- Coming back counts as a new signup date; staying
                     -- subscribed leaves the original date alone.
                     subscribed_at   = CASE
                                         WHEN subscribers.is_active THEN subscribers.subscribed_at
                                         ELSE now()
                                       END
            RETURNING id
       )
       SELECT (SELECT id FROM upserted) AS id,
              COALESCE((SELECT is_active FROM prior), FALSE) AS already_subscribed`,
      [normalized, profile.name || null, profile.googleSub || null],
    );

    if (!row || !row.id) {
      return { ok: false, error: "Could not record the subscription." };
    }

    return { ok: true, alreadySubscribed: row.already_subscribed };
  } catch (err) {
    console.error("[Subscribers] Signup failed:", err.message || err);
    return { ok: false, error: "Could not record the subscription." };
  }
}

/** Mark a subscriber inactive without losing their signup history. */
async function unsubscribe(email) {
  const normalized = normalizeEmail(email);
  if (!normalized) {
    return { ok: false, error: "Missing email." };
  }

  if (!(await isDatabaseReady())) {
    return {
      ok: false,
      retryable: true,
      error: "Unsubscribe is temporarily unavailable. Try again shortly.",
    };
  }

  try {
    // Unconditionally ok: an address that was never subscribed is already in
    // the state the caller asked for, and saying so would leak whether it is
    // on the list.
    await query(
      `UPDATE subscribers
          SET is_active = FALSE, unsubscribed_at = now()
        WHERE email = $1 AND is_active`,
      [normalized],
    );

    return { ok: true };
  } catch (err) {
    console.error("[Subscribers] Unsubscribe failed:", err.message || err);
    return { ok: false, error: "Could not complete the unsubscribe." };
  }
}

/** Every address currently signed up for the digest. */
async function getActiveSubscriberEmails() {
  if (!(await isDatabaseReady())) return [];

  try {
    const data = await rows(
      `SELECT email FROM subscribers WHERE is_active ORDER BY subscribed_at`,
    );
    return data.map((row) => row.email);
  } catch (err) {
    console.error("[Subscribers] List fetch failed:", err.message || err);
    return [];
  }
}

module.exports = {
  subscribe,
  unsubscribe,
  getActiveSubscriberEmails,
};
