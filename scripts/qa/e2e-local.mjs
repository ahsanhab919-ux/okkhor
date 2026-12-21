#!/usr/bin/env node
// Fast local Playwright E2E runner against the prebuilt standalone Next.js server.
//
// `next dev` compiles routes on demand, so running parallel Playwright workers against a cold dev
// server takes ~2 minutes and triggers navigation timeouts. Running against `.next/standalone`
// serves precompiled routes in milliseconds and handles `--workers=4` cleanly.
//
// Usage:
//   npm run test:e2e:local
//   npm run test:e2e:local -- --grep-invert @member
//   npm run test:e2e:local -- --build tests/e2e/o-1-landing.spec.ts
//
// Builds automatically when `.next/standalone/server.js` is absent (or when `--build` is passed).
// All other CLI flags are forwarded directly to `playwright test`.
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const standaloneEntry = path.join(root, ".next", "standalone", "server.js");
const PLAYWRIGHT_CLI = fileURLToPath(
  new URL("../../node_modules/@playwright/test/cli.js", import.meta.url),
);

const rawArgs = process.argv.slice(2);
const forceBuild = rawArgs.includes("--build");
const forwardedArgs = rawArgs.filter((arg) => arg !== "--build");

function runCommand(command, args, env) {
  return new Promise((resolve) => {
    const child = spawn(command, args, {
      cwd: root,
      stdio: "inherit",
      env,
      shell: process.platform === "win32" && command.endsWith(".cmd"),
    });

    child.on("error", (error) => {
      console.error(`[e2e:local] failed to start ${command}:`, error);
      resolve(1);
    });
    child.on("exit", (code) => resolve(code ?? 1));
  });
}

if (forceBuild || !existsSync(standaloneEntry)) {
  console.log("[e2e:local] building standalone bundle (npm run build)...");
  const buildCode = await runCommand(process.platform === "win32" ? "npm.cmd" : "npm", ["run", "build"], process.env);

  if (buildCode !== 0) {
    process.exit(buildCode);
  }
}

const playwrightArgs = ["test", ...forwardedArgs];

if (
  !forwardedArgs.some(
    (arg) =>
      arg === "--workers" ||
      arg.startsWith("--workers=") ||
      arg === "-j" ||
      arg.startsWith("-j"),
  )
) {
  playwrightArgs.push("--workers=4");
}

const baseUrl = process.env.OKKHOR_BASE_URL ?? "http://localhost:3000";

const env = {
  ...process.env,
  OKKHOR_BASE_URL: baseUrl,
  PLAYWRIGHT_WEBSERVER_COMMAND: process.env.PLAYWRIGHT_WEBSERVER_COMMAND ?? "npm run start",
  // Satisfy the standalone production boot guard locally without hitting a real webhook.
  NOTIFICATION_EMAIL_WEBHOOK_URL:
    process.env.NOTIFICATION_EMAIL_WEBHOOK_URL ?? "http://127.0.0.1:0/noop",
  // Keep background cron/outbox loops quiet during local browser runs.
  OPERATIONAL_SCHEDULER_ENABLED: process.env.OPERATIONAL_SCHEDULER_ENABLED ?? "false",
  OUTBOX_RELAY_ENABLED: process.env.OUTBOX_RELAY_ENABLED ?? "false",
};

console.log(`[e2e:local] running Playwright against ${baseUrl} via standalone server`);
const exitCode = await runCommand(process.execPath, [PLAYWRIGHT_CLI, ...playwrightArgs], env);
process.exit(exitCode);
