#!/usr/bin/env node
// Pre-trusts a device for a QA member so a scripted sign-in skips the email step-up (the real
// "known device" path). Prints the raw device token to pass as the `okkhor_device` cookie — feed it
// to `npm run qa:verify` as MEMBER_DEVICE_TOKEN.
//
//   doppler run --project okkhor --config stg -- npm run qa:trust-device -- <email> [deviceType]
import { randomBytes, randomUUID, createHash } from "node:crypto";

import { connect } from "./_db.mjs";

const [, , email, deviceType = "computer"] = process.argv;

if (!email) {
  console.error("usage: npm run qa:trust-device -- <email> [deviceType]");
  process.exit(2);
}

const { client } = await connect();

const { rows } = await client.query("SELECT id FROM auth_users WHERE email = $1", [email]);

if (!rows[0]) {
  throw new Error(`no user with email ${email}`);
}

const userId = rows[0].id;
const token = randomBytes(32).toString("base64url");
const hash = createHash("sha256").update(token).digest("hex");
const now = new Date().toISOString();

await client.query(
  `INSERT INTO auth_devices
     (id, user_id, device_hash, created_at, last_seen_at, device_type, device_name, user_agent, first_seen_at, last_ip)
   VALUES ($1, $2, $3, $4::timestamptz, $5::timestamptz, $6, $7, $8, $9::timestamptz, $10)`,
  [randomUUID(), userId, hash, now, now, deviceType, "QA flow checker", "okkhor-qa-flow-check/1.0", now, "127.0.0.1"],
);

console.log(`trusted device for ${email} (${deviceType})`);
console.log(`DEVICE_TOKEN=${token}`);

await client.end();
