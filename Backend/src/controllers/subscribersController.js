const { subscribersService } = require("../models");
const { verifyGoogleIdToken } = require("../services/googleAuth");

/**
 * Subscribe to the daily digest.
 *
 * The body carries a Google ID token (`credential`), not an email: the
 * address is taken from the token only after its signature is verified, so a
 * caller cannot sign anyone else up.
 */
async function subscribe(req, res) {
  const { credential } = req.body || {};

  const verification = await verifyGoogleIdToken(credential);
  if (!verification.ok) {
    return res
      .status(verification.status || 401)
      .json({ error: verification.error });
  }

  const { email, name, sub } = verification.profile;
  const result = await subscribersService.subscribe(email, {
    name,
    googleSub: sub,
  });

  if (!result.ok) {
    // A database that is down is a server-side problem, not a bad request:
    // answering 400 would tell the visitor their address was rejected.
    return res.status(result.retryable ? 503 : 400).json({ error: result.error });
  }

  if (result.alreadySubscribed) {
    return res.status(200).json({
      email,
      message:
        "You're already subscribed. News will be sent to your mail at 7:00 AM in the morning.",
      alreadySubscribed: true,
    });
  }

  return res.status(201).json({ email, message: "Subscribed. See you at 7AM." });
}

async function unsubscribe(req, res) {
  const email = req.query.email || req.body?.email;
  const result = await subscribersService.unsubscribe(email);

  if (!result.ok) {
    return res.status(result.retryable ? 503 : 400).json({ error: result.error });
  }

  return res.json({ message: "Unsubscribed." });
}

module.exports = {
  subscribe,
  unsubscribe,
};
