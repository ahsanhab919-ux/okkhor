// Shared ephemeral trusted-device helper for member E2E runners (`e2e-member.mjs` and
// `e2e-local.mjs --member`).
//
// Member flows cannot sign in from a clean Playwright profile: Okkhor only returns `authenticated`
// when the browser presents an `okkhor_device` cookie whose sha256 hash exists in `auth_devices`.
// Minting a throwaway device per run keeps the suite honest without hard-coding a permanent shared
// device, and revoking it in `finally` leaves the database clean even on test failure or SIGINT.
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { rm } from "node:fs/promises";
import path from "node:path";

import { connect } from "./_db.mjs";

export const DEFAULT_MEMBER_EMAIL = "miriam.gault@demo.okkhor.io";
const DEVICE_TYPE = "computer";
const DEVICE_NAME = "okkhor-e2e-ephemeral";

/**
 * Mints an ephemeral `auth_devices` row for `email` and returns the raw cookie token, storage-state
 * path, and an idempotent `revoke()` function that removes the storage state, deletes the exact
 * device row, and closes the database connection.
 */
export async function mintEphemeralMemberDevice({
  email = process.env.MEMBER_EMAIL ?? DEFAULT_MEMBER_EMAIL,
  logPrefix = "e2e:member",
  userAgent = "okkhor-e2e-member/1.0",
  storageStatePath,
  connectFn = connect,
} = {}) {
  const { client, label } = await connectFn();
  const deviceId = randomUUID();
  const resolvedStorageStatePath =
    storageStatePath ??
    process.env.MEMBER_STORAGE_STATE_PATH ??
    path.join("test-results", ".auth", `member-${deviceId}.json`);
  let inserted = false;
  let revoked = false;

  const revoke = async () => {
    if (revoked) return;
    revoked = true;
    try {
      await rm(resolvedStorageStatePath, { force: true });
      if (inserted) {
        await client.query("DELETE FROM auth_devices WHERE id = $1", [deviceId]);
        console.log(`[${logPrefix}] revoked ephemeral trusted device ${deviceId}`);
      }
    } finally {
      await client.end();
    }
  };

  try {
    const { rows } = await client.query("SELECT id FROM auth_users WHERE email = $1", [email]);

    if (!rows[0]) {
      throw new Error(`no user with email ${email} — run \`npm run qa:bootstrap\` or \`npm run db:seed-demo\` first`);
    }

    const userId = rows[0].id;
    const token = randomBytes(32).toString("base64url");
    const hash = createHash("sha256").update(token).digest("hex");
    const now = new Date().toISOString();

    await client.query(
      `INSERT INTO auth_devices
         (id, user_id, device_hash, created_at, last_seen_at, device_type, device_name, user_agent, first_seen_at, last_ip)
       VALUES ($1, $2, $3, $4::timestamptz, $5::timestamptz, $6, $7, $8, $9::timestamptz, $10)`,
      [deviceId, userId, hash, now, now, DEVICE_TYPE, DEVICE_NAME, userAgent, now, "127.0.0.1"],
    );
    inserted = true;

    console.log(`[${logPrefix}] minted ephemeral trusted device ${deviceId} for ${email} on ${label}`);

    return {
      deviceId,
      email,
      label,
      token,
      storageStatePath: resolvedStorageStatePath,
      revoke,
    };
  } catch (error) {
    await revoke();
    throw error;
  }
}
