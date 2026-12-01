#!/usr/bin/env node
require("../src/config/env");

const {
  sendEmail,
  verifyConnection,
  checkDeliveryConfig,
} = require("../src/services/email/mailer");

/**
 * Send a test email through the configured Gmail account.
 *
 *   node Backend/scripts/send-test-email.js someone@example.com
 *   node Backend/scripts/send-test-email.js someone@example.com --digest
 *
 * Without --digest it sends a short "the mailer works" note. With it, the
 * real daily digest is built from the database and sent to that one address,
 * which is the honest end-to-end check: same template, same code path, same
 * stories the 07:00 cron would use.
 */

async function main() {
  const args = process.argv.slice(2);
  const asDigest = args.includes("--digest");
  const to = args.find((arg) => !arg.startsWith("--"));

  if (!to) {
    console.error(
      "Usage: node Backend/scripts/send-test-email.js <address> [--digest]",
    );
    process.exit(1);
  }

  for (const problem of checkDeliveryConfig()) {
    console.warn(`[config] ${problem}`);
  }

  process.stdout.write("Checking Gmail credentials... ");
  const check = await verifyConnection();
  if (!check.ok) {
    console.error(`failed\n${check.error}`);
    process.exit(1);
  }
  console.log("ok");

  const message = asDigest
    ? await buildDigestMessage()
    : {
        subject: "TechPulse mailer test",
        text:
          "This is a test from TechPulse.\n\n" +
          "If you are reading it, Gmail SMTP is configured correctly and the " +
          "7:00 AM digest can be delivered.\n",
        html:
          '<div style="font-family:ui-monospace,Menlo,monospace;line-height:1.6">' +
          "<h2>TechPulse mailer test</h2>" +
          "<p>If you are reading this, Gmail SMTP is configured correctly and " +
          "the 7:00 AM digest can be delivered.</p></div>",
      };

  console.log(`Sending "${message.subject}" to ${to}...`);
  const result = await sendEmail({ to, ...message });

  if (!result.ok) {
    console.error(`Send failed: ${result.error}`);
    process.exit(1);
  }

  console.log(`Sent. message-id: ${result.id}`);
  console.log(`accepted: ${(result.accepted || []).join(", ") || "none"}`);
  if (result.rejected?.length) {
    console.log(`rejected: ${result.rejected.join(", ")}`);
  }
  process.exit(0);
}

/** Build today's real digest, without sending it to the subscriber list. */
async function buildDigestMessage() {
  const { runDailyDigest } = require("../src/jobs/dailyDigest");
  const preview = await runDailyDigest({ dryRun: true });

  if (!preview.ok) {
    throw new Error(preview.error || "Could not build the digest.");
  }

  console.log(`Built digest with ${preview.count} stories.`);
  return { subject: preview.subject, html: preview.html, text: preview.text };
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
