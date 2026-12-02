const express = require("express");
const { extractStyleguide } = require("../services/contextStyleguide");

const router = express.Router();

router.post("/extract", async (req, res) => {
  try {
    const { target, refresh = false } = req.body || {};
    if (typeof refresh !== "boolean") {
      return res.status(400).json({ error: "refresh must be a boolean." });
    }

    const result = await extractStyleguide({ target, refresh });
    if (!result?.styleguide) {
      return res.status(502).json({
        error: "Context.dev returned a response without styleguide data.",
        requestId: result?.request_id,
      });
    }

    return res.json(result);
  } catch (error) {
    const status = error.status || error.statusCode || 502;
    const message = status >= 500 && !error.status
      ? "Styleguide extraction failed. Check the target URL and try again."
      : error.message;
    if (status >= 500 && !error.status) {
      console.error("[Styleguide] extraction failed:", error.message || error);
    }
    return res.status(status).json({ error: message });
  }
});

module.exports = router;
