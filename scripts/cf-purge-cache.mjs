#!/usr/bin/env node
/**
 * Invalidates Cloudflare R2 page delivery artifacts (`cache/delivery/*`) AND Cloudflare edge cache
 * (including Worker `/__edge-artifact/*` entries) after a VPS deploy so neither R2 nor Cloudflare
 * edge ever serves stale HTML referencing deleted `/_next/static/*` chunks from a previous build.
 *
 * Usage:
 *   doppler run --project okkhor --config stg -- node scripts/cf-purge-cache.mjs --env qa
 *   doppler run --project okkhor --config prd -- node scripts/cf-purge-cache.mjs --env prod
 */

const args = process.argv.slice(2);
const envIndex = args.indexOf("--env");
const env = envIndex !== -1 ? args[envIndex + 1] : "qa";
const purgeAll = args.includes("--all") || env === "prod";

const token = process.env.CLOUDFLARE_API_TOKEN?.trim();
const zoneId = (process.env.CLOUDFLARE_ZONE_ID ?? process.env.ZONE_ID)?.trim();
const accountId = (process.env.CLOUDFLARE_ACCOUNT_ID ?? process.env.R2_ACCOUNT_ID)?.trim();
const r2Bucket =
  process.env.R2_BUCKET?.trim() || (env === "prod" ? "okkhor-media" : "okkhor-media-qa");

if (!token || !zoneId) {
  console.error("Missing CLOUDFLARE_API_TOKEN or CLOUDFLARE_ZONE_ID in environment.");
  process.exit(1);
}

const cfHeaders = {
  authorization: `Bearer ${token}`,
  "content-type": "application/json",
};

// 1. Clear stale Next.js R2 cache (`cache/` — both `cache//route-cache/*` ISR entries and
//    `cache/delivery/*` Worker artifacts; never touches `images/`, `brand/`, `captions/`, `media/`).
async function clearR2DeliveryArtifacts() {
  if (!accountId || !r2Bucket) {
    console.warn("Skipping R2 cache/ cleanup (missing CLOUDFLARE_ACCOUNT_ID or R2_BUCKET).");
    return 0;
  }

  let cursor;
  const keys = [];
  do {
    const qs = new URLSearchParams({ prefix: "cache/", per_page: "1000" });
    if (cursor) qs.set("cursor", cursor);
    const listRes = await fetch(
      `https://api.cloudflare.com/client/v4/accounts/${accountId}/r2/buckets/${r2Bucket}/objects?${qs}`,
      { headers: { authorization: `Bearer ${token}` } },
    );
    const listJson = await listRes.json().catch(() => ({}));
    if (!listRes.ok || listJson.success !== true) {
      console.warn("R2 list warning:", listRes.status, JSON.stringify(listJson));
      return 0;
    }
    for (const obj of listJson.result ?? []) {
      if (obj?.key) keys.push(obj.key);
    }
    cursor = listJson.result_info?.is_truncated ? listJson.result_info?.cursor : undefined;
  } while (cursor);

  if (keys.length === 0) return 0;

  let deleted = 0;
  // Delete in parallel batches of 20 using Cloudflare R2 single-object DELETE endpoint.
  for (let i = 0; i < keys.length; i += 20) {
    const batch = keys.slice(i, i + 20);
    await Promise.all(
      batch.map(async (key) => {
        const encodedKey = key
          .split("/")
          .map((seg) => encodeURIComponent(seg))
          .join("/");
        const delRes = await fetch(
          `https://api.cloudflare.com/client/v4/accounts/${accountId}/r2/buckets/${r2Bucket}/objects/${encodedKey}`,
          { method: "DELETE", headers: { authorization: `Bearer ${token}` } },
        );
        if (delRes.ok) deleted++;
      }),
    );
  }
  return deleted;
}

const deletedArtifacts = await clearR2DeliveryArtifacts();
console.log(`R2 delivery artifacts cleared (${r2Bucket}: ${deletedArtifacts} objects).`);

// 2. Purge Cloudflare edge cache (both public URLs AND Worker `/__edge-artifact/*` cache entries).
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

const QA_ARTIFACT_PATHS = [
  "/__edge-artifact/index",
  "/__edge-artifact/",
  "/__edge-artifact/en",
  "/__edge-artifact/bn",
  "/__edge-artifact/en/scholars",
  "/__edge-artifact/bn/scholars",
  "/__edge-artifact/en/topics",
  "/__edge-artifact/bn/topics",
  "/__edge-artifact/en/learning",
  "/__edge-artifact/bn/learning",
];

if (purgeAll) {
  const res = await fetch(`https://api.cloudflare.com/client/v4/zones/${zoneId}/purge_cache`, {
    method: "POST",
    headers: cfHeaders,
    body: JSON.stringify({ purge_everything: true }),
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok || payload.success !== true) {
    console.error("Cloudflare cache purge failed:", res.status, JSON.stringify(payload));
    process.exit(1);
  }
  console.log(`Cloudflare cache purged (${env}: purge_everything, zone=${zoneId}).`);
} else {
  const allUrls = [...QA_PUBLIC_PATHS, ...QA_ARTIFACT_PATHS].map(
    (p) => `https://qa.okkhor.io${p}`,
  );
  // Cloudflare allows up to 30 URLs per purge_cache call.
  for (let i = 0; i < allUrls.length; i += 30) {
    const chunk = allUrls.slice(i, i + 30);
    const res = await fetch(`https://api.cloudflare.com/client/v4/zones/${zoneId}/purge_cache`, {
      method: "POST",
      headers: cfHeaders,
      body: JSON.stringify({ files: chunk }),
    });
    const payload = await res.json().catch(() => ({}));
    if (!res.ok || payload.success !== true) {
      console.error("Cloudflare cache purge failed:", res.status, JSON.stringify(payload));
      process.exit(1);
    }
  }
  console.log(`Cloudflare cache purged (${env}: ${allUrls.length} QA + artifact URLs, zone=${zoneId}).`);
}
