#!/usr/bin/env node
// Runs the member (signed-in) E2E specs behind an *ephemeral* trusted device: it mints a device row
// for the demo member, runs `playwright test --grep @member` with the raw token in the environment,
// then revokes the exact row it created — even when the tests fail.
//
// Member flows cannot sign in from a clean Playwright profile: Okkhor only returns `authenticated`
// when the browser presents an `okkhor_device` cookie whose sha256 hash exists in `auth_devices`.
// Minting a throwaway device per run keeps the suite honest without hard-coding a permanent shared
// device (the failure mode the QA review called out).
//
//   doppler run --project okkhor --config stg -- npm run test:e2e:member
//   doppler run --project okkhor --config stg -- npm run test:e2e:member -- tests/e2e/o-6-member-sign-in.spec.ts
//
// Doppler supplies the database URL (see scripts/qa/_db.mjs). Extra CLI args are forwarded to
// Playwright; `--grep @member` is added unless the caller already passed one.
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

import { mintEphemeralMemberDevice } from "./_member-device.mjs";

const PLAYWRIGHT_CLI = fileURLToPath(new URL("../../node_modules/@playwright/test/cli.js", import.meta.url));

const forwardedArgs = process.argv.slice(2);
const args = ["test", ...forwardedArgs];

if (!forwardedArgs.some((arg) => arg === "--grep" || arg.startsWith("--grep="))) {
  args.push("--grep", "@member");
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
  args.push("--workers=4");
}

const device = await mintEphemeralMemberDevice({ logPrefix: "e2e:member" });
let child;
let interruptedBy;

// An interrupted run must still revoke the device row it minted: Node's default SIGINT/SIGTERM
// handlers exit immediately, which skips the `finally` below. Intercept both, stop the Playwright
// child, and let the awaited run unwind into that `finally` before the process exits.
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    interruptedBy = signal;
    child?.kill(signal);
  });
}

try {
  const exitCode = await new Promise((resolve) => {
    child = spawn(process.execPath, [PLAYWRIGHT_CLI, ...args], {
      stdio: "inherit",
      env: {
        ...process.env,
        MEMBER_DEVICE_TOKEN: device.token,
        MEMBER_STORAGE_STATE_PATH: device.storageStatePath,
      },
    });

    child.on("error", (error) => {
      console.error("[e2e:member] failed to start Playwright:", error);
      resolve(1);
    });
    child.on("exit", (code) => resolve(code ?? 1));
  });

  process.exitCode = exitCode;
} finally {
  await device.revoke();
}

if (interruptedBy) {
  // 128 + signo (SIGINT 2, SIGTERM 15) is the shell's convention for a signal-terminated exit.
  process.exitCode = 128 + (interruptedBy === "SIGINT" ? 2 : 15);
}
