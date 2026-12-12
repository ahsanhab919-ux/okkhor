#!/usr/bin/env node
// Idempotently provisions the two QA role fixtures the demo/admin seeders do not cover, and clears
// the stale device rows that were blocking the mobile-tier member's sign-in:
//
//   • free user   — `learner`, no membership          (paywall-denied / limited-access testing)
//   • plain admin — `learner` + `admin`, NO super_admin (admin console *without* owner controls)
//
// Both get a known password so they can be signed in from a clean client, and both are stripped of
// any membership row so "free" stays "free" across re-runs. The demo members keep the paid tiers
// granted by scripts/qa/grant-memberships.mjs; the plain admin is deliberately left without a
// membership so it never inherits the super-admin's premium device cap.
//
// The plain admin takes the administrator sign-in branch, so it returns `totp_enroll_required` on
// first sign-in (the QA flow checker, `npm run qa:verify`, captures the secret and completes
// enrolment) — exactly like the bootstrapped super admin.
//
//   doppler run --project okkhor --config stg -- npm run qa:provision-roles
//
// Password source (never printed): QA_ROLE_PASSWORD, else DEMO_SEED_PASSWORD, else OkkhorDemo2026.
import { randomUUID } from "node:crypto";

import { hash } from "bcryptjs";

import { connect } from "./_db.mjs";

const PASSWORD =
  process.env.QA_ROLE_PASSWORD?.trim() ||
  process.env.DEMO_SEED_PASSWORD?.trim() ||
  "OkkhorDemo2026";

const FREE_USER_EMAIL = process.env.QA_FREE_USER_EMAIL?.trim() || "free.user@demo.okkhor.io";
const PLAIN_ADMIN_EMAIL = process.env.QA_PLAIN_ADMIN_EMAIL?.trim() || "admin.qa@okkhor.io";
// The lowest paid tier (mobile, `maxSignedInDevices: 1`); its cap is easily exhausted by test
// sign-ins, which then blocks sign-in with AUTH_DEVICE_LIMIT_REACHED.
const MOBILE_TIER_EMAIL = process.env.QA_MOBILE_MEMBER_EMAIL?.trim() || "nadia.rahman@demo.okkhor.io";

const FIXTURES = [
  { email: FREE_USER_EMAIL, roles: ["learner"], displayName: "QA Free User", locale: "en-BD" },
  { email: PLAIN_ADMIN_EMAIL, roles: ["learner", "admin"], displayName: "QA Staff Admin", locale: "en-BD" },
];

const { client, label } = await connect();

console.log(`db target: ${label}`);

const now = new Date().toISOString();
const passwordHash = await hash(PASSWORD, 12);

for (const fixture of FIXTURES) {
  const { rows } = await client.query(
    `INSERT INTO auth_users
       (id, email, email_verified_at, phone_number, display_name, locale, roles,
        created_at, updated_at, password_updated_at, password_hash)
     VALUES ($1, $2, $3::timestamptz, NULL, $4, $5, $6::jsonb, $3::timestamptz, $3::timestamptz, $3::timestamptz, $7)
     ON CONFLICT (email) DO UPDATE SET
       roles = EXCLUDED.roles,
       display_name = EXCLUDED.display_name,
       locale = EXCLUDED.locale,
       email_verified_at = EXCLUDED.email_verified_at,
       password_hash = EXCLUDED.password_hash,
       password_updated_at = EXCLUDED.password_updated_at,
       updated_at = EXCLUDED.updated_at
     RETURNING id`,
    [randomUUID(), fixture.email, now, fixture.displayName, fixture.locale, JSON.stringify(fixture.roles), passwordHash],
  );

  const userId = rows[0].id;

  // Keep the fixtures membership-free so "free user" is genuinely free on every re-run.
  const { rowCount: clearedMemberships } = await client.query("DELETE FROM memberships WHERE user_id = $1", [userId]);

  console.log(
    `ensured ${fixture.email}  roles=[${fixture.roles.join(", ")}]  membership-cleared=${clearedMemberships}  id=${userId}`,
  );
}

// A member at their device cap cannot sign in on a new device; the mobile tier's cap is 1, so the
// mobile fixture accumulates blocks fastest. Clearing its device rows restores a clean sign-in.
const { rowCount: clearedDevices } = await client.query(
  `DELETE FROM auth_devices WHERE user_id = (SELECT id FROM auth_users WHERE email = $1)`,
  [MOBILE_TIER_EMAIL],
);

console.log(`cleared ${clearedDevices} stale device row(s) for ${MOBILE_TIER_EMAIL} (mobile tier cap = 1)`);

const { rows: verify } = await client.query(
  `SELECT u.email, u.roles, (m.tier IS NOT NULL AND m.revoked_at IS NULL) AS has_membership
   FROM auth_users u
   LEFT JOIN memberships m ON m.user_id = u.id
   WHERE u.email = ANY($1::text[])
   ORDER BY u.email`,
  [[FREE_USER_EMAIL, PLAIN_ADMIN_EMAIL]],
);

console.log("\nfixtures:");
for (const r of verify) {
  console.log(`  ${r.email}  roles=[${(Array.isArray(r.roles) ? r.roles : []).join(", ")}]  membership=${r.has_membership ? "active" : "none"}`);
}

await client.end();
