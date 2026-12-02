const ContextDev = require("context.dev");
const net = require("net");

function isPrivateIpv4(hostname) {
  const parts = hostname.split(".").map(Number);
  if (parts.length !== 4 || parts.some((part) => part < 0 || part > 255)) {
    return false;
  }
  const [a, b] = parts;
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 100 && b >= 64 && b <= 127) ||
    a >= 224
  );
}

function isPublicHostname(hostname) {
  const normalized = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!normalized || normalized === "localhost" || normalized.endsWith(".localhost")) {
    return false;
  }
  if (net.isIP(normalized) === 4) return !isPrivateIpv4(normalized);
  if (net.isIP(normalized) === 6) {
    return normalized === "::ffff:0:0" ||
      (!normalized.startsWith("fc") &&
        !normalized.startsWith("fd") &&
        !normalized.startsWith("fe8") &&
        !normalized.startsWith("fe9") &&
        !normalized.startsWith("fea") &&
        !normalized.startsWith("feb") &&
        normalized !== "::1" &&
        normalized !== "::");
  }
  return (
    !normalized.endsWith(".local") &&
    !normalized.endsWith(".internal") &&
    /^[a-z0-9.-]+$/.test(normalized) &&
    normalized.includes(".") &&
    !normalized.startsWith(".") &&
    !normalized.endsWith(".") &&
    !normalized.includes("..")
  );
}

/** Convert a user-entered domain or URL to one documented API parameter. */
function normalizeStyleguideTarget(input) {
  if (typeof input !== "string" || input.trim().length < 3) {
    const error = new Error("Enter a valid public website domain or URL.");
    error.status = 400;
    throw error;
  }

  const value = input.trim();
  const hasScheme = /^[a-z][a-z\d+.-]*:\/\//i.test(value);
  const looksLikeUrl = hasScheme || value.includes("/") || value.includes("?");
  let parsed;
  try {
    parsed = new URL(hasScheme ? value : `https://${value}`);
  } catch {
    const error = new Error("Enter a valid public website domain or URL.");
    error.status = 400;
    throw error;
  }

  if (!(["http:", "https:"].includes(parsed.protocol)) || parsed.username || parsed.password) {
    const error = new Error("Use a public HTTP or HTTPS website URL without credentials.");
    error.status = 400;
    throw error;
  }
  if (!isPublicHostname(parsed.hostname)) {
    const error = new Error("Private, local, and IP address targets are not supported.");
    error.status = 400;
    throw error;
  }
  if (parsed.port && !["80", "443"].includes(parsed.port)) {
    const error = new Error("Only websites on standard HTTP or HTTPS ports are supported.");
    error.status = 400;
    throw error;
  }

  if (looksLikeUrl && (parsed.pathname !== "/" || parsed.search || parsed.hash)) {
    parsed.hash = "";
    return { directUrl: parsed.toString() };
  }

  return { domain: parsed.hostname };
}

function getApiKey() {
  const apiKey = process.env.CONTEXT_DEV_API_KEY;
  if (!apiKey) {
    const error = new Error("Context.dev is not configured. Set CONTEXT_DEV_API_KEY on the server.");
    error.status = 503;
    throw error;
  }
  return apiKey;
}

async function extractStyleguide({ target, refresh = false, clientFactory } = {}) {
  const input = normalizeStyleguideTarget(target);
  const client = clientFactory
    ? clientFactory(getApiKey())
    : new ContextDev({ apiKey: getApiKey(), timeout: 65000 });

  return client.web.extractStyleguide({
    ...input,
    ...(refresh ? { maxAgeMs: 0 } : {}),
  });
}

module.exports = { extractStyleguide, normalizeStyleguideTarget };
