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
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { rm } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { connect } from "./_db.mjs";

const EMAIL = process.env.MEMBER_EMAIL ?? "miriam.gault@demo.okkhor.io";
const DEVICE_TYPE = "computer";
const DEVICE_NAME = "okkhor-e2e-ephemeral";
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

const { client, label } = await connect();
const deviceId = randomUUID();
const storageStatePath =
  process.env.MEMBER_STORAGE_STATE_PATH ?? path.join("test-results", ".auth", `member-${deviceId}.json`);
let token;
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
  const { rows } = await client.query("SELECT id FROM auth_users WHERE email = $1", [EMAIL]);

  if (!rows[0]) {
    throw new Error(`no user with email ${EMAIL} — run \`npm run qa:bootstrap\` first`);
  }

  const userId = rows[0].id;
  token = randomBytes(32).toString("base64url");
  const hash = createHash("sha256").update(token).digest("hex");
  const now = new Date().toISOString();

  await client.query(
    `INSERT INTO auth_devices
       (id, user_id, device_hash, created_at, last_seen_at, device_type, device_name, user_agent, first_seen_at, last_ip)
     VALUES ($1, $2, $3, $4::timestamptz, $5::timestamptz, $6, $7, $8, $9::timestamptz, $10)`,
    [deviceId, userId, hash, now, now, DEVICE_TYPE, DEVICE_NAME, "okkhor-e2e-member/1.0", now, "127.0.0.1"],
  );

  console.log(`[e2e:member] minted ephemeral trusted device ${deviceId} for ${EMAIL} on ${label}`);

  const exitCode = await new Promise((resolve) => {
    child = spawn(process.execPath, [PLAYWRIGHT_CLI, ...args], {
      stdio: "inherit",
      env: {
        ...process.env,
        MEMBER_DEVICE_TOKEN: token,
        MEMBER_STORAGE_STATE_PATH: storageStatePath,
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
  await rm(storageStatePath, { force: true });
  await client.query("DELETE FROM auth_devices WHERE id = $1", [deviceId]);
  console.log(`[e2e:member] revoked ephemeral trusted device ${deviceId}`);
  await client.end();
}

if (interruptedBy) {
  // 128 + signo (SIGINT 2, SIGTERM 15) is the shell's convention for a signal-terminated exit.
  process.exitCode = 128 + (interruptedBy === "SIGINT" ? 2 : 15);
}
