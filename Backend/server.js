require("./src/config/env");

const app = require("./src/app");
const { isDatabaseConfigured, ensureSchema } = require("./src/config/db");

// Start the persistent API and its scheduled jobs.
async function start() {
  // Create the tables before anything queries them. The scheduler kicks off
  // an ingest run as soon as it is required, so this has to come first.
  if (isDatabaseConfigured) {
    await ensureSchema();
  }

  if (process.env.ENABLE_LOCAL_CRON !== "false") {
    require("./src/jobs/scheduler");
  } else {
    console.log(
      "[Server] Local cron scheduler disabled (ENABLE_LOCAL_CRON=false)",
    );
  }

  const PORT = process.env.PORT || 3000;

  app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
  });
}

start();

module.exports = app;
