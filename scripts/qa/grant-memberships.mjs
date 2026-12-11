#!/usr/bin/env node
// Grants an active membership to the QA admin + seeded demo users so members-only content (gated
// HLS playback) is reachable. Idempotent: upserts on `memberships.user_id`.
//
//   doppler run --project okkhor --config stg -- npm run qa:memberships
import { connect } from "./_db.mjs";

/** [email, tier] — the QA fixture set. Tier ranks: mobile 0 < standard 1 < premium 2. */
const GRANTS = [
  ["admin@okkhor.io", "premium"],
  ["miriam.gault@demo.okkhor.io", "standard"],
  ["elena.rostova@demo.okkhor.io", "standard"],
  ["arnab.chatterjee@demo.okkhor.io", "standard"],
  ["nadia.rahman@demo.okkhor.io", "mobile"],
];

const { client } = await connect();

for (const [email, tier] of GRANTS) {
  const { rowCount } = await client.query(
    `INSERT INTO memberships (user_id, access_starts_at, access_ends_at, tier, plan_code, revoked_at, updated_at)
     SELECT id, now() - interval '1 day', now() + interval '365 days', $2, 'qa-seed-annual', NULL, now()
     FROM auth_users WHERE email = $1
     ON CONFLICT (user_id) DO UPDATE SET
       access_starts_at = EXCLUDED.access_starts_at,
       access_ends_at = EXCLUDED.access_ends_at,
       tier = EXCLUDED.tier,
       plan_code = EXCLUDED.plan_code,
       revoked_at = NULL,
       updated_at = EXCLUDED.updated_at`,
    [email, tier],
  );

  console.log(`granted ${tier} -> ${email} (rows=${rowCount})`);
}

const { rows } = await client.query(
  `SELECT u.email, m.tier, m.access_ends_at
   FROM memberships m JOIN auth_users u ON u.id = m.user_id
   ORDER BY u.email`,
);

console.log("active memberships:");
for (const r of rows) {
  console.log(`  ${r.email} ${r.tier} ends=${r.access_ends_at?.toISOString?.() ?? r.access_ends_at}`);
}

await client.end();
