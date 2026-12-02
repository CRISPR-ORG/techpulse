const { test } = require("node:test");
const assert = require("node:assert/strict");
const {
  extractStyleguide,
  normalizeStyleguideTarget,
} = require("../src/services/contextStyleguide");

test("normalizes a domain into the documented domain parameter", () => {
  assert.deepEqual(normalizeStyleguideTarget("example.com"), {
    domain: "example.com",
  });
  assert.deepEqual(normalizeStyleguideTarget("https://www.example.com/"), {
    domain: "www.example.com",
  });
});

test("uses directUrl for a specific page URL", () => {
  assert.deepEqual(
    normalizeStyleguideTarget("https://example.com/pricing?plan=pro#details"),
    { directUrl: "https://example.com/pricing?plan=pro" },
  );
});

test("rejects malformed, private, and non-HTTP targets", () => {
  for (const target of ["", "not a url", "localhost", "127.0.0.1", "http://192.168.1.2", "ftp://example.com"]) {
    assert.throws(() => normalizeStyleguideTarget(target), { status: 400 });
  }
});

test("passes the official default-cache and force-refresh SDK arguments", async () => {
  const previousKey = process.env.CONTEXT_DEV_API_KEY;
  process.env.CONTEXT_DEV_API_KEY = "test-key-that-is-not-used-for-network";
  const calls = [];
  const response = { status: "ok", styleguide: { colors: { accent: "#00ff41" } } };
  const clientFactory = () => ({
    web: {
      async extractStyleguide(params) {
        calls.push(params);
        return response;
      },
    },
  });

  try {
    assert.equal(await extractStyleguide({ target: "example.com", clientFactory }), response);
    assert.equal(await extractStyleguide({ target: "example.com", refresh: true, clientFactory }), response);
    assert.deepEqual(calls, [{ domain: "example.com" }, { domain: "example.com", maxAgeMs: 0 }]);
  } finally {
    if (previousKey === undefined) delete process.env.CONTEXT_DEV_API_KEY;
    else process.env.CONTEXT_DEV_API_KEY = previousKey;
  }
});

test("requires a server-side API key before constructing the SDK client", async () => {
  const previousKey = process.env.CONTEXT_DEV_API_KEY;
  delete process.env.CONTEXT_DEV_API_KEY;
  try {
    await assert.rejects(extractStyleguide({ target: "example.com" }), { status: 503 });
  } finally {
    if (previousKey !== undefined) process.env.CONTEXT_DEV_API_KEY = previousKey;
  }
});
