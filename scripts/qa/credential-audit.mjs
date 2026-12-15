#!/usr/bin/env node
// QA credential readiness audit. Enumerates every QA account with its roles, membership, scholar
// verification and TOTP state straight from the database, then probes the live sign-in for each
// account whose password is resolvable from the environment.
//
// Passwords are read from the environment (Doppler-injected) and are NEVER printed; only the
// sign-in outcome is reported.
//
//   doppler run --project okkhor --config stg -- node scripts/qa/credential-audit.mjs
//
// Env:
//   QA_BASE           override the target (default https://qa.okkhor.io)
//   DEMO_SEED_PASSWORD  override the seeded demo-member password (default OkkhorDemo2026)
//   BOOTSTRAP_ADMIN_EMAIL / BOOTSTRAP_ADMIN_PASSWORD  the super-admin credential
import { connect } from "./_db.mjs";

const BASE = process.env.QA_BASE || "https://qa.okkhor.io";
const DEMO_PASSWORD = process.env.DEMO_SEED_PASSWORD?.trim() || "OkkhorDemo2026";
const ADMIN_EMAIL = process.env.BOOTSTRAP_ADMIN_EMAIL?.trim() || "admin@okkhor.io";
const ADMIN_PASSWORD = process.env.BOOTSTRAP_ADMIN_PASSWORD ?? "";
// The plain-admin fixture provisioned by scripts/qa/provision-role-users.mjs (see docs/qa/credentials.md).
const PLAIN_ADMIN_EMAIL = process.env.QA_PLAIN_ADMIN_EMAIL?.trim() || "admin.qa@okkhor.io";
const FREE_USER_EMAIL = process.env.QA_FREE_USER_EMAIL?.trim() || "free.user@demo.okkhor.io";
const QA_ROLE_PASSWORD = process.env.QA_ROLE_PASSWORD?.trim() || DEMO_PASSWORD;

const { client, label } = await connect();

// Correlated subqueries (not joins) so a user with several `auth_devices` rows is not duplicated.
const { rows } = await client.query(`
  SELECT
    u.email,
    u.roles,
    u.display_name,
    u.locale,
    u.account_kind,
    u.staff_tier,
    (u.email_verified_at IS NOT NULL) AS email_verified,
    (SELECT m.tier            FROM memberships           m WHERE m.user_id = u.id ORDER BY m.updated_at DESC LIMIT 1) AS tier,
    (SELECT m.access_ends_at  FROM memberships           m WHERE m.user_id = u.id ORDER BY m.updated_at DESC LIMIT 1) AS access_ends_at,
    (SELECT (m.revoked_at IS NOT NULL) FROM memberships  m WHERE m.user_id = u.id ORDER BY m.updated_at DESC LIMIT 1) AS membership_revoked,
    (SELECT s.status          FROM scholar_verifications s WHERE s.applicant_id = u.id ORDER BY s.created_at DESC LIMIT 1) AS scholar_status,
    EXISTS (SELECT 1 FROM auth_totp_credentials t WHERE t.user_id = u.id) AS totp_enrolled,
    (SELECT count(*) FROM auth_devices          d WHERE d.user_id = u.id) AS device_count
  FROM auth_users u
  WHERE u.email NOT LIKE '%@example.%'
  ORDER BY u.email
`);

console.log(`\nQA base: ${BASE}`);
console.log(`db target: ${label}`);
console.log(`accounts (non-example): ${rows.length}\n`);

function passwordFor(email) {
  if (email === ADMIN_EMAIL) {
    return ADMIN_PASSWORD || undefined;
  }
  if (email === PLAIN_ADMIN_EMAIL || email === FREE_USER_EMAIL) {
    return QA_ROLE_PASSWORD;
  }
  if (email.endsWith("@demo.okkhor.io")) {
    return DEMO_PASSWORD;
  }
  return undefined;
}

// Staff credentials belong to a different portal than the member screen: an admin presents to
// `POST /api/auth/login` with `portal: "admin"`, and the owner to its own `POST /api/auth/owner/login`.
// Probing them through the member flow would answer `AUTH_INVALID_CREDENTIALS` for a *correct*
// password (`assertPortal`), reporting a false failure.
function portalFor(row) {
  if (row.account_kind === "staff") {
    return row.staff_tier === "owner" ? "owner" : "admin";
  }
  return "member";
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// The sign-in route is throttled per client IP and per account (10 attempts / 300s, fail-closed —
// see AUTH_RATE_LIMITS.login / .loginAccount). Space the probes, and on a 429 wait out the *whole*
// window before retrying: the retry budget must exceed the window (8 x 60s = 480s > 300s) or a
// saturated window can never clear and the retries only delay a false failure.
const PROBE_GAP_MS = 1500;
const RATE_LIMIT_WINDOW_MS = 300_000;
const RATE_LIMIT_BACKOFF_MS = 60_000;
const MAX_429_RETRIES = Math.ceil((RATE_LIMIT_WINDOW_MS + RATE_LIMIT_BACKOFF_MS) / RATE_LIMIT_BACKOFF_MS);

async function postLogin(email, password, portal) {
  const endpoint = portal === "owner" ? `${BASE}/api/auth/owner/login` : `${BASE}/api/auth/login`;
  const body = portal === "admin" ? { email, password, portal: "admin" } : { email, password };

  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "user-agent": "okkhor-qa-credential-audit/1.0",
      origin: BASE,
      "sec-fetch-site": "same-origin",
    },
    body: JSON.stringify(body),
    redirect: "manual",
  });

  let json;
  const text = await res.text();
  try {
    json = JSON.parse(text);
  } catch {
    /* non-JSON */
  }

  return { status: res.status, body: json };
}

async function probeLogin(email, password, portal) {
  for (let attempt = 0; ; attempt += 1) {
    const out = await postLogin(email, password, portal);

    if (out.status !== 429 || attempt >= MAX_429_RETRIES) {
      return out;
    }

    console.log(`    (rate-limited; waiting ${RATE_LIMIT_BACKOFF_MS / 1000}s before retry ${attempt + 1}/${MAX_429_RETRIES})`);
    await sleep(RATE_LIMIT_BACKOFF_MS);
  }
}

const PASSWORD_OK = new Set([
  "authenticated",
  "step_up_required",
  "totp_required",
  "totp_enroll_required",
]);

const summary = [];
let probed = 0;

for (const r of rows) {
  const roles = Array.isArray(r.roles) ? r.roles : [];
  // A tier row alone does not mean access: the window can have lapsed (`access_ends_at` in the
  // past) even while the row stands, so an expired fixture must not read as `active`.
  const expired = r.access_ends_at ? new Date(r.access_ends_at).getTime() <= Date.now() : false;
  const membership = r.membership_revoked
    ? "revoked"
    : r.tier
      ? expired
        ? `expired(${r.tier})`
        : `active(${r.tier})`
      : "none";

  const portal = portalFor(r);

  console.log(`• ${r.email}`);
  console.log(`    account=${r.account_kind ?? "member"}${r.staff_tier ? "/" + r.staff_tier : ""}  portal=${portal}  roles=[${roles.join(", ")}]  membership=${membership}  scholar=${r.scholar_status ?? "-"}  totp=${r.totp_enrolled ? "enrolled" : "none"}  verified=${r.email_verified ? "yes" : "NO"}  devices=${r.device_count}`);

  const password = passwordFor(r.email);

  if (!password) {
    console.log("    login: SKIPPED (no password in environment)");
    summary.push({ email: r.email, roles: roles.join(","), login: "skipped" });
    continue;
  }

  if (probed > 0) {
    await sleep(PROBE_GAP_MS);
  }

  const out = await probeLogin(r.email, password, portal);
  probed += 1;

  // A 429 means the throttle refused the attempt, so sign-in was never evaluated — it is an
  // indeterminate outcome, not a bad credential. Reporting it as `fail` (the old behaviour) made a
  // rate-limit artefact look like a credential gap.
  const throttled = out.status === 429 && out.body?.error?.code === "AUTH_RATE_LIMITED";
  const ok = out.status === 200 && PASSWORD_OK.has(out.body?.status);
  const outcome = ok
    ? out.body.status
    : throttled
      ? "THROTTLED(429 AUTH_RATE_LIMITED)"
      : `FAIL(${out.status}${out.body?.error?.code ? " " + out.body.error.code : ""})`;

  console.log(`    login: ${ok ? "PASS" : throttled ? "THROTTLED" : "FAIL"} -> ${outcome}`);
  summary.push({ email: r.email, roles: roles.join(","), login: ok ? "pass" : throttled ? "throttled" : "fail", outcome });
}

console.log("\nSUMMARY");
for (const s of summary) {
  console.log(`  ${s.login.padEnd(9)} ${s.email}  [${s.roles}]  ${s.outcome ?? ""}`);
}

const failed = summary.filter((s) => s.login === "fail");
const throttled = summary.filter((s) => s.login === "throttled");

if (throttled.length > 0) {
  console.error(`\n${throttled.length} account(s) could not be probed (rate-limited). Re-run in ${RATE_LIMIT_WINDOW_MS / 1000}s.`);
}

if (failed.length > 0 || throttled.length > 0) {
  console.error(`\nQA credential audit FAILED (${failed.length} failed, ${throttled.length} unverified).`);
  process.exitCode = 1;
} else {
  console.log(`\nQA credential audit passed (${summary.filter((s) => s.login === "pass").length} accounts verified).`);
}

await client.end();
