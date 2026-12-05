#!/usr/bin/env node
// Verifies every key in .env.example exists in each Doppler config, and that configs do not drift
// from each other. Requires the Doppler CLI and access to the `okkhor` project.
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
]);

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
  if (!missing.length)
    console.log(`✓ ${config}: all ${required.size} .env.example keys present`);
}

const all = new Set(Object.values(keysByConfig).flatMap((s) => [...s]));
for (const [config, keys] of Object.entries(keysByConfig)) {
  const drift = [...all].filter(
    (k) =>
      !keys.has(k) &&
      !["STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET"].includes(k),
  );
  if (drift.length) {
    failed = true;
    console.error(`✗ ${config}: drifted, lacks ${drift.join(", ")}`);
  }
}
process.exit(failed ? 1 : 0);
