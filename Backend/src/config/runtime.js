const isServerless = Boolean(process.env.AWS_LAMBDA_FUNCTION_NAME);

/**
 * True when it is safe to persist to the local filesystem.
 * Set DISABLE_DISK_CACHE=true to force it off anywhere.
 */
function canUseDiskCache() {
  if (process.env.DISABLE_DISK_CACHE === "true") return false;
  return !isServerless;
}

module.exports = {
  isServerless,
  canUseDiskCache,
};
