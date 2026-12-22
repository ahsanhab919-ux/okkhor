#!/usr/bin/env node
// Verifies every key in .env.example exists in each Doppler config, and that configs do not drift
// from each other. Also enforces that the configured payment provider's credentials are nonblank —
// the same rule the CI drift check (.github/workflows/doppler-check.yml) applies, reading the shared
// provider map in infrastructure/payment-provider-credentials.json. Requires the Doppler CLI and
// access to the `okkhor` project.
// Usage: npm run env:check            (dev, stg, prd)
//        npm run env:check -- stg prd (subset)
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const PROJECT = "okkhor";
const configs = process.argv.slice(2).length
  ? process.argv.slice(2)
  : ["dev", "stg", "prd"];
const required = new Set(
  readFileSync(new URL("../.env.example", import.meta.url), "utf8")
    .split("\n")
    .map((line) => line.match(/^([A-Z0-9_]+)=/)?.[1])
    .filter(Boolean),
);
// Keys that may legitimately be blank in a given environment.
const optionalBlank = new Set([
  "GEMINI_API_KEY",
  "OPENROUTER_API_KEY",
  "SSLCOMMERZ_STORE_ID",
  "SSLCOMMERZ_STORE_PASSWORD",
  "SSLCOMMERZ_BASE_URL",
  "BKASH_BASE_URL",
  "STRIPE_SECRET_KEY",
  "STRIPE_WEBHOOK_SECRET",
  "NEXT_PUBLIC_CDN_BASE_URL",
  "MEDIA_CDN_BASE_URL",
  "MEDIA_CDN_TOKEN_SECRET",
  "MEDIA_VIEWER_COOKIE_DOMAIN",
  "ADMIN_TOTP_BYPASS",
  // The delivery-webhook ingest endpoint fails closed (401) when its signing secret is unset, so a
  // blank secret is a valid "no inbound bounce callback configured yet" state in any environment.
  "NOTIFICATION_DELIVERY_WEBHOOK_SECRET",
  // The QoE ingest path is dark unless all three K2 keys are set (qoe-config.ts), so they may
  // legitimately be blank in an environment that has not provisioned a K2 stream yet.
  "QOE_K2_STREAM_ID",
  "QOE_K2_SUBSCRIPTION_ID",
  "QOE_K2_API_TOKEN",
]);
// provider → its required credential keys; shared with the GitHub drift check. A selected provider
// whose credentials are blank passes a presence-only check but fails checkout with
// MEMBERSHIP_PROVIDER_INVALID, so blanks are a hard failure outside dev.
const providerCredentials = JSON.parse(
  readFileSync(
    new URL("../infrastructure/payment-provider-credentials.json", import.meta.url),
    "utf8",
  ),
);

const keysByConfig = {};
let failed = false;
for (const config of configs) {
  let secrets;
  try {
    secrets = JSON.parse(
      execFileSync(
        "doppler",
        [
          "secrets",
          "download",
          "--no-file",
          "--format",
          "json",
          "-p",
          PROJECT,
          "-c",
          config,
        ],
        { encoding: "utf8" },
      ),
    );
  } catch {
    console.error(
      `✗ ${config}: cannot read config (run \`doppler login\`, check access)`,
    );
    failed = true;
    continue;
  }
  const keys = Object.keys(secrets).filter((k) => !k.startsWith("DOPPLER_"));
  keysByConfig[config] = new Set(keys);
  const missing = [...required].filter((k) => !(k in secrets));
  const blank = keys.filter(
    (k) => secrets[k] === "" && !optionalBlank.has(k) && config !== "dev",
  );
  if (missing.length) {
    failed = true;
    console.error(`✗ ${config}: missing ${missing.join(", ")}`);
  }
  if (blank.length) console.warn(`! ${config}: blank ${blank.join(", ")}`);

  // The selected payment provider's credentials must be nonblank — a blank value is present but
  // still breaks checkout.
  const provider = secrets.MEMBERSHIP_PAYMENT_PROVIDER || "bkash";
  const credentials = providerCredentials[provider];
  if (!credentials) {
    failed = true;
    console.error(`✗ ${config}: unsupported MEMBERSHIP_PAYMENT_PROVIDER: ${provider}`);
  } else if (config !== "dev") {
    const blankCredentials = credentials.filter((k) => !secrets[k]);
    if (blankCredentials.length) {
      failed = true;
      console.error(
        `✗ ${config}: ${provider} is selected but ${blankCredentials.join(", ")} is blank`,
      );
    }
  }

  if (!missing.length)
    console.log(`✓ ${config}: all ${required.size} .env.example keys present`);
}

// Keys that legitimately live in a subset of configs and must not count as drift. `CLOUDFLARE_ZONE_ID`
// is held only by `prd` by design (docs/runbooks/edge-cache-rules.md); `qa:edge` resolves the zone
// id at runtime when the env var is absent, so dev/stg never need it. `CONTEXT7_API_KEY` and
// `TESTFARM_API_KEY` are dev/QA tooling credentials, and `DEMO_SEED_PASSWORD` / `QA_ROLE_PASSWORD`
// seed only the demo and QA fixtures — none of them belong in `prd`, so a config that lacks them is
// correctly scoped rather than drifted.
const driftExempt = new Set([
  "STRIPE_SECRET_KEY",
  "STRIPE_WEBHOOK_SECRET",
  "CLOUDFLARE_ZONE_ID",
  "CONTEXT7_API_KEY",
  "TESTFARM_API_KEY",
  "DEMO_SEED_PASSWORD",
  "QA_ROLE_PASSWORD",
  // QA-only enrolled TOTP credentials (stg only — never in prd or dev).
  "QA_OWNER_TOTP_SECRET",
  "QA_OWNER_RECOVERY_CODES",
  "QA_ADMIN_TOTP_SECRET",
  "QA_ADMIN_RECOVERY_CODES",
  // Local dev / Postman runner credentials (dev only — never in stg or prd).
  "OWNER_TOTP_SECRET",
  "POSTMAN_ADMIN_EMAIL",
  "POSTMAN_ADMIN_PASSWORD",
  "POSTMAN_MEMBER_DEVICE_TOKEN",
  "POSTMAN_MEMBER_EMAIL",
  "POSTMAN_MEMBER_PASSWORD",
]);
const all = new Set(Object.values(keysByConfig).flatMap((s) => [...s]));
for (const [config, keys] of Object.entries(keysByConfig)) {
  const drift = [...all].filter((k) => !keys.has(k) && !driftExempt.has(k));
  if (drift.length) {
    failed = true;
    console.error(`✗ ${config}: drifted, lacks ${drift.join(", ")}`);
  }
}
process.exit(failed ? 1 : 0);
