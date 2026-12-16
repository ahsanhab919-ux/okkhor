#!/usr/bin/env node
// Idempotently provisions the two QA role fixtures the demo/admin seeders do not cover, and clears
// the stale device rows that were blocking the mobile-tier member's sign-in:
//
//   • free user   — a `member` with `learner`, no membership          (paywall-denied testing)
//   • staff admin — a `staff` account at `staffTier: "admin"`, no member role, holding the full
//                   scope set (admin console *without* owner controls)
//
// Staff-ness is the `accountKind`/`staffTier` pair, not a member role (spec §3.1), so the old
// `["learner", "admin"]` fixture is no longer expressible — `admin`/`super_admin` are retired
// values that fail the request schemas outright (§3.6). The equivalent admin is an account kind
// plus the thirteen scope rows written below. The owner-only screens (`/admin-console/users`,
// `/permissions`) stay out of reach because they gate on the owner **tier**, not on scopes (§6.4),
// so this fixture still exercises "admin without owner controls".
//
// Both get a known password so they can be signed in from a clean client, and both are stripped of
// any membership row so "free" stays "free" across re-runs. The demo members keep the paid tiers
// granted by scripts/qa/grant-memberships.mjs; the staff admin is deliberately left without a
// membership so it never inherits the owner's premium device cap.
//
// The staff admin takes the administrator sign-in branch, so it returns `totp_enroll_required` on
// first sign-in (the QA flow checker, `npm run qa:verify`, captures the secret and completes
// enrolment) — exactly like the bootstrapped owner.
//
// Every scope row records its granter, so an owner must exist first: `npm run db:bootstrap-admin`.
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

// The full staff scope vocabulary, mirroring the CHECK list on `auth_staff_scope_grants`
// (`20261212130000_staff_identity_and_scope_grants.sql`). Only the owner holds scopes implicitly,
// so an `admin`-tier account needs one row per scope.
const ADMIN_SCOPES = [
  "content-review",
  "moderation",
  "media-manager",
  "finance",
  "membership-admin",
  "scholar-review",
  "curriculum-editor",
  "community-manager",
  "analytics-viewer",
  "audit-viewer",
  "settings-admin",
  "communications",
  "task-manager",
];

const FIXTURES = [
  {
    email: FREE_USER_EMAIL,
    accountKind: "member",
    staffTier: null,
    roles: ["learner"],
    displayName: "QA Free User",
    locale: "en-BD",
  },
  {
    email: PLAIN_ADMIN_EMAIL,
    accountKind: "staff",
    staffTier: "admin",
    roles: [],
    displayName: "QA Staff Admin",
    locale: "en-BD",
  },
];

const { client, label } = await connect();

console.log(`db target: ${label}`);

const now = new Date().toISOString();
const passwordHash = await hash(PASSWORD, 12);

// Every grant row names who conferred it, and only the owner may, so a missing owner fails loudly
// here instead of writing a dangling `granted_by` foreign key.
const owner = await client.query("SELECT id FROM auth_users WHERE staff_tier = 'owner' LIMIT 1");

if (owner.rowCount !== 1) {
  throw new Error(
    "No owner account found. Run `npm run db:bootstrap-admin` before provisioning the QA roles.",
  );
}

const ownerId = owner.rows[0].id;

for (const fixture of FIXTURES) {
  const { rows } = await client.query(
    `INSERT INTO auth_users
       (id, email, email_verified_at, phone_number, display_name, locale, roles,
        account_kind, staff_tier,
        created_at, updated_at, password_updated_at, password_hash)
     VALUES ($1, $2, $3::timestamptz, NULL, $4, $5, $6::jsonb, $7, $8, $3::timestamptz, $3::timestamptz, $3::timestamptz, $9)
     ON CONFLICT (lower(email), account_kind) DO UPDATE SET
       staff_tier = EXCLUDED.staff_tier,
       roles = EXCLUDED.roles,
       display_name = EXCLUDED.display_name,
       locale = EXCLUDED.locale,
       email_verified_at = EXCLUDED.email_verified_at,
       password_hash = EXCLUDED.password_hash,
       password_updated_at = EXCLUDED.password_updated_at,
       updated_at = EXCLUDED.updated_at
     RETURNING id`,
    [
      randomUUID(),
      fixture.email,
      now,
      fixture.displayName,
      fixture.locale,
      JSON.stringify(fixture.roles),
      fixture.accountKind,
      fixture.staffTier,
      passwordHash,
    ],
  );

  const userId = rows[0].id;

  // A staff account is structurally not a member, so its authority is the grant rows and nothing
  // else. Re-runs refresh `granted_at` without duplicating rows.
  if (fixture.accountKind === "staff") {
    await client.query(
      `INSERT INTO auth_staff_scope_grants (user_id, scope, granted_by)
       SELECT $1, scope, $2 FROM unnest($3::text[]) AS scope
       ON CONFLICT (user_id, scope) DO UPDATE SET granted_by = EXCLUDED.granted_by, granted_at = now()`,
      [userId, ownerId, ADMIN_SCOPES],
    );
  }

  // Keep the fixtures membership-free so "free user" is genuinely free on every re-run.
  const { rowCount: clearedMemberships } = await client.query("DELETE FROM memberships WHERE user_id = $1", [userId]);

  const kind = fixture.staffTier ? `${fixture.accountKind}/${fixture.staffTier}` : fixture.accountKind;

  console.log(
    `ensured ${fixture.email}  account=${kind}  roles=[${fixture.roles.join(", ")}]  membership-cleared=${clearedMemberships}  id=${userId}`,
  );
}

// A member at their device cap cannot sign in on a new device; the mobile tier's cap is 1, so the
// mobile fixture accumulates blocks fastest. Clearing its device rows restores a clean sign-in.
// The lookup is restricted to the member row and matched case-insensitively: a staff fixture can
// share the same address, and the bare scalar subquery would then raise `more than one row` and
// abort before the member's stale devices are cleared.
const { rowCount: clearedDevices } = await client.query(
  `DELETE FROM auth_devices
    WHERE user_id = (
      SELECT id FROM auth_users WHERE lower(email) = lower($1) AND account_kind = 'member'
    )`,
  [MOBILE_TIER_EMAIL],
);

console.log(`cleared ${clearedDevices} stale device row(s) for ${MOBILE_TIER_EMAIL} (mobile tier cap = 1)`);

const { rows: verify } = await client.query(
  `SELECT u.email, u.account_kind, u.staff_tier, u.roles,
          (SELECT count(*) FROM auth_staff_scope_grants g WHERE g.user_id = u.id) AS scope_count,
          (m.tier IS NOT NULL AND m.revoked_at IS NULL) AS has_membership
   FROM auth_users u
   LEFT JOIN memberships m ON m.user_id = u.id
   WHERE u.email = ANY($1::text[])
   ORDER BY u.email`,
  [[FREE_USER_EMAIL, PLAIN_ADMIN_EMAIL]],
);

console.log("\nfixtures:");
for (const r of verify) {
  const kind = r.staff_tier ? `${r.account_kind}/${r.staff_tier}` : r.account_kind;
  console.log(
    `  ${r.email}  account=${kind}  roles=[${(Array.isArray(r.roles) ? r.roles : []).join(", ")}]  scopes=${r.scope_count}  membership=${r.has_membership ? "active" : "none"}`,
  );
}

await client.end();
