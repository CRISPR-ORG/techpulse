const crypto = require("crypto");
const jwt = require("jsonwebtoken");
const axios = require("axios");

/**
 * Verification of "Sign in with Google" ID tokens.
 *
 * The browser gets a signed JWT (the `credential` from Google Identity
 * Services) and posts it here. We never trust the email inside it until the
 * signature has been checked against Google's published public keys, because
 * anyone can POST an arbitrary JSON body to /api/subscribe.
 *
 * Verification is done locally (fetch Google's JWKS, check RS256 signature,
 * issuer, audience and expiry) rather than by calling Google's tokeninfo
 * endpoint on every signup - one cached key fetch per hour instead of a
 * round trip per request.
 */

const GOOGLE_CERTS_URL = "https://www.googleapis.com/oauth2/v3/certs";
const GOOGLE_ISSUERS = ["https://accounts.google.com", "accounts.google.com"];
const DEFAULT_CERTS_TTL_MS = 60 * 60 * 1000; // 1h, if Google sends no max-age

/** @type {{ keys: Map<string, crypto.KeyObject>, expiresAt: number } | null} */
let certsCache = null;

/** The OAuth client ID(s) this backend accepts tokens for. */
function getAllowedAudiences() {
  return String(process.env.GOOGLE_CLIENT_ID || "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
}

function isConfigured() {
  return getAllowedAudiences().length > 0;
}

/** Honour the Cache-Control max-age Google sends with its key set. */
function ttlFromHeaders(headers) {
  const match = /max-age=(\d+)/i.exec(headers?.["cache-control"] || "");
  if (!match) return DEFAULT_CERTS_TTL_MS;
  const seconds = Number(match[1]);
  return Number.isFinite(seconds) && seconds > 0
    ? seconds * 1000
    : DEFAULT_CERTS_TTL_MS;
}

async function fetchCerts() {
  const { data, headers } = await axios.get(GOOGLE_CERTS_URL, {
    timeout: 10000,
  });

  const keys = new Map();
  for (const jwk of data?.keys || []) {
    if (!jwk?.kid) continue;
    // Node can build a public key straight from a JWK - no PEM conversion
    // and no extra dependency needed.
    keys.set(jwk.kid, crypto.createPublicKey({ key: jwk, format: "jwk" }));
  }

  certsCache = { keys, expiresAt: Date.now() + ttlFromHeaders(headers) };
  return certsCache;
}

/**
 * The public key for a given `kid`. Google rotates its signing keys, so an
 * unknown kid triggers exactly one forced refetch before we give up.
 */
async function getSigningKey(kid) {
  if (!certsCache || certsCache.expiresAt <= Date.now()) {
    await fetchCerts();
  }

  if (!certsCache.keys.has(kid)) {
    await fetchCerts(); // key rotation
  }

  return certsCache.keys.get(kid) || null;
}

/**
 * Verify a Google ID token and return the identity it proves.
 *
 * @param {string} credential Raw JWT from Google Identity Services.
 * @returns {Promise<{ ok: true, profile: { email: string, name: string, givenName: string, sub: string } }
 *   | { ok: false, error: string, status?: number }>}
 */
async function verifyGoogleIdToken(credential) {
  const token = String(credential || "").trim();
  if (!token) {
    return { ok: false, error: "Missing Google credential." };
  }

  const audiences = getAllowedAudiences();
  if (audiences.length === 0) {
    return {
      ok: false,
      error: "Google sign-in is not configured on the server.",
      status: 503,
    };
  }

  let decoded;
  try {
    decoded = jwt.decode(token, { complete: true });
  } catch {
    decoded = null;
  }

  const kid = decoded?.header?.kid;
  if (!kid || decoded?.header?.alg !== "RS256") {
    return { ok: false, error: "Malformed Google credential.", status: 401 };
  }

  let key;
  try {
    key = await getSigningKey(kid);
  } catch (err) {
    console.error(
      "[GoogleAuth] Could not fetch Google signing keys:",
      err.message || err,
    );
    return {
      ok: false,
      error: "Could not reach Google to verify your sign-in. Try again.",
      status: 503,
    };
  }

  if (!key) {
    return { ok: false, error: "Unrecognized Google signing key.", status: 401 };
  }

  let payload;
  try {
    payload = jwt.verify(token, key, {
      algorithms: ["RS256"],
      audience: audiences,
      issuer: GOOGLE_ISSUERS,
    });
  } catch (err) {
    console.error("[GoogleAuth] Token verification failed:", err.message || err);
    return {
      ok: false,
      error: "Google sign-in could not be verified. Try again.",
      status: 401,
    };
  }

  // `email_verified` is false for some Workspace edge cases; an unverified
  // address would let someone sign up a mailbox they don't own.
  if (!payload.email || payload.email_verified === false) {
    return {
      ok: false,
      error: "Your Google account has no verified email address.",
      status: 401,
    };
  }

  return {
    ok: true,
    profile: {
      email: String(payload.email).trim().toLowerCase(),
      name: payload.name || "",
      givenName: payload.given_name || "",
      sub: payload.sub,
    },
  };
}

module.exports = {
  verifyGoogleIdToken,
  isConfigured,
};
