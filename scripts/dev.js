#!/usr/bin/env node
/**
 * Starts the Express API and the Vite dev server together.
 *
 * `npm run dev` used to start only Vite, so every /api request hit the proxy
 * with nothing listening on :3000 and failed with ECONNREFUSED. Running both
 * from one command keeps the two in sync and shuts them down together.
 *
 * Usage:
 *   npm run dev            # API + frontend
 *   npm run dev -- --api   # API only
 *   npm run dev -- --web   # frontend only
 */
const { spawn } = require("node:child_process");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const args = process.argv.slice(2);
const onlyApi = args.includes("--api");
const onlyWeb = args.includes("--web");

const targets = [];
if (!onlyWeb) {
  targets.push({
    name: "api",
    color: "\x1b[36m", // cyan
    cwd: path.join(root, "Backend"),
    args: ["run", "dev"],
  });
}
if (!onlyApi) {
  targets.push({
    name: "web",
    color: "\x1b[35m", // magenta
    cwd: path.join(root, "frontend"),
    args: ["run", "dev"],
  });
}

const children = [];
let shuttingDown = false;

function prefix(name, color, stream) {
  let buffer = "";
  stream.setEncoding("utf8");
  stream.on("data", (chunk) => {
    buffer += chunk;
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      process.stdout.write(`${color}[${name}]\x1b[0m ${line}\n`);
    }
  });
  stream.on("end", () => {
    if (buffer) process.stdout.write(`${color}[${name}]\x1b[0m ${buffer}\n`);
  });
}

function shutdown(code) {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const child of children) {
    if (child.exitCode === null && child.signalCode === null) {
      child.kill("SIGTERM");
    }
  }
  // Give the children a moment to exit cleanly, then force it.
  setTimeout(() => {
    for (const child of children) {
      if (child.exitCode === null && child.signalCode === null) {
        child.kill("SIGKILL");
      }
    }
    process.exit(code);
  }, 3000).unref();
}

for (const target of targets) {
  const child = spawn("npm", target.args, {
    cwd: target.cwd,
    env: process.env,
    stdio: ["inherit", "pipe", "pipe"],
  });
  prefix(target.name, target.color, child.stdout);
  prefix(target.name, target.color, child.stderr);
  child.on("exit", (code, signal) => {
    if (shuttingDown) return;
    console.error(
      `\n[dev] ${target.name} exited (${signal ?? code}). Stopping the rest...`,
    );
    shutdown(code ?? 1);
  });
  children.push(child);
}

process.on("SIGINT", () => shutdown(0));
process.on("SIGTERM", () => shutdown(0));
