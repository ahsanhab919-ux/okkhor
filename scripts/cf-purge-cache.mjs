#!/usr/bin/env node
/**
 * Purges Cloudflare edge cache after a VPS deploy so Cloudflare never serves stale HTML
 * referencing deleted `/_next/static/*` chunks from the previous Next.js build.
 *
 * Usage:
 *   doppler run --project okkhor --config stg -- node scripts/cf-purge-cache.mjs --env qa
 *   doppler run --project okkhor --config prd -- node scripts/cf-purge-cache.mjs --env prod
 *
 * QA purges by explicit `files` list on `qa.okkhor.io` so QA deploys never evict production
 * `okkhor.io` cache (both hosts share the Pro zone). Production purges `purge_everything: true`
 * (or `--files-only` for targeted URLs).
 */

const args = process.argv.slice(2);
const envIndex = args.indexOf("--env");
const env = envIndex !== -1 ? args[envIndex + 1] : "qa";
const purgeAll = args.includes("--all") || env === "prod";

const token = process.env.CLOUDFLARE_API_TOKEN?.trim();
const zoneId = (process.env.CLOUDFLARE_ZONE_ID ?? process.env.ZONE_ID)?.trim();

if (!token || !zoneId) {
  console.error("Missing CLOUDFLARE_API_TOKEN or CLOUDFLARE_ZONE_ID in environment.");
  process.exit(1);
}

const QA_PUBLIC_PATHS = [
  "/",
  "/en",
  "/bn",
  "/archive",
  "/en/archive",
  "/bn/archive",
  "/community",
  "/en/community",
  "/bn/community",
  "/scholars",
  "/en/scholars",
  "/bn/scholars",
  "/topics",
  "/en/topics",
  "/bn/topics",
  "/learning",
  "/en/learning",
  "/bn/learning",
];

const body = purgeAll
  ? { purge_everything: true }
  : {
      files: QA_PUBLIC_PATHS.map((p) => `https://qa.okkhor.io${p}`),
    };

const res = await fetch(`https://api.cloudflare.com/client/v4/zones/${zoneId}/purge_cache`, {
  method: "POST",
  headers: {
    authorization: `Bearer ${token}`,
    "content-type": "application/json",
  },
  body: JSON.stringify(body),
});

const payload = await res.json().catch(() => ({}));
if (!res.ok || payload.success !== true) {
  console.error("Cloudflare cache purge failed:", res.status, JSON.stringify(payload));
  process.exit(1);
}

const mode = purgeAll ? "purge_everything" : `${body.files.length} QA URLs`;
console.log(`Cloudflare cache purged (${env}: ${mode}, zone=${zoneId}).`);
