const nodemailer = require("nodemailer");
require("../../config/env");

/**
 * Outbound email, sent through Gmail's SMTP server.
 *
 * Authentication uses an App Password (Google Account > Security > 2-Step
 * Verification > App passwords), not the account's own password and not
 * OAuth. An App Password is a bearer credential for this one application:
 * it works from cron, Docker and serverless alike, and - unlike an OAuth
 * refresh token issued by an app still in "Testing" - it does not expire
 * after seven days and leave the digest silently unsent.
 *
 * Gmail enforces a daily recipient cap (roughly 500/day for a personal
 * account, 2,000/day for Workspace). Every Bcc counts separately, so one
 * digest to N subscribers consumes N of that quota.
 */

const SMTP_HOST = "smtp.gmail.com";
const SMTP_PORT = 465; // implicit TLS

function getUser() {
  return String(process.env.GMAIL_USER || "").trim();
}

/**
 * App Passwords are displayed as four groups of four ("abcd efgh ijkl mnop")
 * and are usually pasted that way. Gmail wants the 16 characters with no
 * spaces, so strip whitespace rather than fail on a value that looks right.
 */
function getPassword() {
  return String(process.env.GMAIL_APP_PASSWORD || "").replace(/\s+/g, "");
}

function isEmailConfigured() {
  return Boolean(getUser() && getPassword());
}

/** The address the digest is sent from. */
function getSender() {
  const configured = String(process.env.DIGEST_FROM_EMAIL || "").trim();
  if (configured) return configured;

  const user = getUser();
  return user ? `TechPulse <${user}>` : "";
}

/** The bare address out of "Name <addr>" or a plain address. */
function addressOf(value) {
  const match = String(value || "").match(/<([^>]+)>/);
  return (match ? match[1] : String(value || "")).trim().toLowerCase();
}

function parseAddressList(value) {
  return (Array.isArray(value) ? value : String(value || "").split(","))
    .map((address) => String(address).trim())
    .filter(Boolean);
}

/**
 * Report configuration that will fail at send time.
 *
 * These problems would otherwise only surface in the log at 07:00, by which
 * point a missing email looks like the cron never ran.
 */
function checkDeliveryConfig() {
  const problems = [];

  if (!getUser()) {
    problems.push("GMAIL_USER is not set - the digest cannot send.");
  }

  if (!getPassword()) {
    problems.push(
      "GMAIL_APP_PASSWORD is not set. Create one at " +
        "myaccount.google.com/apppasswords (2-Step Verification must be on).",
    );
  } else if (getPassword().length !== 16) {
    problems.push(
      "GMAIL_APP_PASSWORD does not look like an App Password: Google issues " +
        "16 characters, and an account password will not work here.",
    );
  }

  const sender = addressOf(getSender());
  const user = getUser().toLowerCase();

  // Gmail only lets an account send as itself or as an alias it has verified
  // (Settings > Accounts > Send mail as). Anything else is rewritten to the
  // authenticated address, so the configured From silently has no effect.
  if (sender && user && sender !== user) {
    problems.push(
      `DIGEST_FROM_EMAIL (${sender}) is not the authenticated account ` +
        `(${user}). Gmail will rewrite the From unless ${sender} is a ` +
        "verified alias on that account.",
    );
  }

  return problems;
}

let transporter = null;

/**
 * The SMTP transport, built once and reused.
 *
 * `pool: true` keeps the connection open across the digest's sends instead of
 * renegotiating TLS each time, which is what Gmail's rate limiter prefers.
 */
function getTransporter() {
  if (transporter) return transporter;

  transporter = nodemailer.createTransport({
    host: SMTP_HOST,
    port: SMTP_PORT,
    secure: true,
    auth: { user: getUser(), pass: getPassword() },
    pool: true,
    maxConnections: 1,
    connectionTimeout: 15000,
    greetingTimeout: 10000,
    socketTimeout: 30000,
  });

  return transporter;
}

/** Check the credentials against Gmail without sending anything. */
async function verifyConnection() {
  if (!isEmailConfigured()) {
    return { ok: false, error: "GMAIL_USER / GMAIL_APP_PASSWORD are not set." };
  }

  try {
    await getTransporter().verify();
    return { ok: true };
  } catch (err) {
    return { ok: false, error: describeError(err) };
  }
}

/** Turn nodemailer/Gmail failures into something actionable in a log. */
function describeError(err) {
  const message = err?.response || err?.message || String(err);

  if (err?.code === "EAUTH" || /invalid login|535/i.test(message)) {
    return (
      `${message} - Gmail rejected the credentials. Check GMAIL_USER, and ` +
      "that GMAIL_APP_PASSWORD is a 16-character App Password (not the " +
      "account password) for that same account."
    );
  }

  if (err?.code === "EENVELOPE") {
    return `${message} - a recipient or sender address was rejected.`;
  }

  if (["ETIMEDOUT", "ECONNECTION", "ESOCKET", "EDNS"].includes(err?.code)) {
    return `${message} - could not reach ${SMTP_HOST}:${SMTP_PORT}.`;
  }

  return message;
}

/**
 * Send one email.
 * Returns { ok, id?, error? } instead of throwing, so a failed digest never
 * takes down the cron job or the request that triggered it.
 */
async function sendEmail({ to, bcc, subject, html, text, from, replyTo }) {
  if (!isEmailConfigured()) {
    return {
      ok: false,
      error:
        "GMAIL_USER / GMAIL_APP_PASSWORD are not set. Add them to " +
        "Backend/.env to enable the daily digest.",
    };
  }

  const toList = parseAddressList(to);

  if (toList.length === 0) {
    return { ok: false, error: "No recipient configured (DIGEST_TO_EMAIL)." };
  }

  const bccList = parseAddressList(bcc);

  try {
    const info = await getTransporter().sendMail({
      from: from || getSender(),
      to: toList,
      ...(bccList.length > 0 ? { bcc: bccList } : {}),
      subject,
      html,
      text,
      ...(replyTo ? { replyTo } : {}),
    });

    // Gmail accepts or rejects each recipient individually; a partial
    // failure must not be reported as a clean send.
    if (Array.isArray(info.rejected) && info.rejected.length > 0) {
      console.warn(
        `[Mailer] Gmail rejected ${info.rejected.length} recipient(s):`,
        info.rejected.join(", "),
      );
    }

    return {
      ok: true,
      id: info.messageId || null,
      accepted: info.accepted || [],
      rejected: info.rejected || [],
      recipients: [...toList, ...bccList].map(addressOf),
    };
  } catch (err) {
    const message = describeError(err);
    console.error("[Mailer] Gmail rejected the send:", message);
    return { ok: false, error: message };
  }
}

module.exports = {
  sendEmail,
  isEmailConfigured,
  checkDeliveryConfig,
  verifyConnection,
};
