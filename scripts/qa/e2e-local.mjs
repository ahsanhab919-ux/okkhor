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
//   npm run test:e2e:local -- --member
//   npm run test:e2e:local:member -- tests/e2e/o-6-member-sign-in.spec.ts
//
// Builds automatically when `.next/standalone/server.js` is absent (or when `--build` is passed).
// Passing `--member` mints an ephemeral trusted device against `.env.local` (or the caller's
// `DATABASE_URL` / `MIGRATION_DATABASE_URL`), defaults `CSP_MODE=enforce`, adds `--grep @member`
// unless a `--grep` flag was supplied, and revokes the device row on exit.
// All other CLI flags are forwarded directly to `playwright test`.
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { mintEphemeralMemberDevice } from "./_member-device.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const standaloneEntry = path.join(root, ".next", "standalone", "server.js");
const PLAYWRIGHT_CLI = fileURLToPath(
  new URL("../../node_modules/@playwright/test/cli.js", import.meta.url),
);

/** Parses local runner flags (`--build`, `--member`) and builds the Playwright CLI argument list. */
export function parseLocalE2eArgs(rawArgs) {
  const forceBuild = rawArgs.includes("--build");
  const memberMode = rawArgs.includes("--member");
  const forwardedArgs = rawArgs.filter((arg) => arg !== "--build" && arg !== "--member");
  const playwrightArgs = ["test", ...forwardedArgs];

  if (
    memberMode &&
    !forwardedArgs.some(
      (arg) =>
        arg === "--grep" ||
        arg.startsWith("--grep=") ||
        arg === "--grep-invert" ||
        arg.startsWith("--grep-invert="),
    )
  ) {
    playwrightArgs.push("--grep", "@member");
  }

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

  return { forceBuild, memberMode, playwrightArgs };
}

/** Builds the environment passed to Playwright and the standalone server. */
export function buildLocalE2eEnv(baseEnv, { memberMode = false, device } = {}) {
  const baseUrl = baseEnv.OKKHOR_BASE_URL ?? "http://localhost:3000";

  return {
    ...baseEnv,
    OKKHOR_BASE_URL: baseUrl,
    PLAYWRIGHT_WEBSERVER_COMMAND: baseEnv.PLAYWRIGHT_WEBSERVER_COMMAND ?? "npm run start",
    // Satisfy the standalone production boot guard locally without hitting a real webhook.
    NOTIFICATION_EMAIL_WEBHOOK_URL:
      baseEnv.NOTIFICATION_EMAIL_WEBHOOK_URL ?? "http://127.0.0.1:0/noop",
    // Keep background cron/outbox loops quiet during local browser runs.
    OPERATIONAL_SCHEDULER_ENABLED: baseEnv.OPERATIONAL_SCHEDULER_ENABLED ?? "false",
    OUTBOX_RELAY_ENABLED: baseEnv.OUTBOX_RELAY_ENABLED ?? "false",
    ...(memberMode ? { CSP_MODE: baseEnv.CSP_MODE ?? "enforce" } : {}),
    ...(device
      ? {
          MEMBER_DEVICE_TOKEN: device.token,
          MEMBER_STORAGE_STATE_PATH: device.storageStatePath,
        }
      : {}),
  };
}

function runCommand(command, args, env, onSpawn) {
  return new Promise((resolve) => {
    const child = spawn(command, args, {
      cwd: root,
      stdio: "inherit",
      env,
      shell: process.platform === "win32" && command.endsWith(".cmd"),
    });
    onSpawn?.(child);

    child.on("error", (error) => {
      console.error(`[e2e:local] failed to start ${command}:`, error);
      resolve(1);
    });
    child.on("exit", (code) => resolve(code ?? 1));
  });
}

async function main() {
  const { forceBuild, memberMode, playwrightArgs } = parseLocalE2eArgs(process.argv.slice(2));

  if (forceBuild || !existsSync(standaloneEntry)) {
    console.log("[e2e:local] building standalone bundle (npm run build)...");
    const buildCode = await runCommand(
      process.platform === "win32" ? "npm.cmd" : "npm",
      ["run", "build"],
      process.env,
    );

    if (buildCode !== 0) {
      process.exit(buildCode);
    }
  }

  let device;
  let activeChild;
  let interruptedBy;

  if (memberMode) {
    const envLocalPath = path.join(root, ".env.local");
    if (existsSync(envLocalPath) && typeof process.loadEnvFile === "function") {
      // `process.loadEnvFile` preserves explicit shell overrides while exposing `.env.local`'s
      // `DATABASE_URL` / `MIGRATION_DATABASE_URL` / `MEMBER_*` values to the device helper.
      process.loadEnvFile(envLocalPath);
    }

    device = await mintEphemeralMemberDevice({ logPrefix: "e2e:local:member" });

    for (const signal of ["SIGINT", "SIGTERM"]) {
      process.on(signal, () => {
        interruptedBy = signal;
        activeChild?.kill(signal);
      });
    }
  }

  try {
    const env = buildLocalE2eEnv(process.env, { memberMode, device });
    console.log(
      `[e2e:local] running Playwright${memberMode ? " (@member)" : ""} against ${env.OKKHOR_BASE_URL} via standalone server`,
    );
    const exitCode = await runCommand(
      process.execPath,
      [PLAYWRIGHT_CLI, ...playwrightArgs],
      env,
      (child) => {
        activeChild = child;
      },
    );
    process.exitCode = exitCode;
  } finally {
    await device?.revoke();
  }

  if (interruptedBy) {
    process.exitCode = 128 + (interruptedBy === "SIGINT" ? 2 : 15);
  }
}

const isEntrypoint =
  typeof process.argv[1] === "string" &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isEntrypoint) {
  await main();
}
