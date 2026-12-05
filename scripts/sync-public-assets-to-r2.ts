/**
 * Syncs the public cover-art and brand assets to the Cloudflare R2 bucket that fronts
 * `NEXT_PUBLIC_CDN_BASE_URL` (§4.5 / D6). The app resolves `/images/…` and `/brand/…` against the CDN
 * origin, so every file under `public/images` and `public/brand` must exist in the bucket under the
 * same key. Idempotent: re-running overwrites with identical bytes.
 *
 * Uploads reuse the platform's hand-rolled SigV4 presigner, so no S3 SDK is required.
 *
 *   doppler run --project okkhor --config prd -- npm run assets:sync:r2 -- --dry-run
 *   doppler run --project okkhor --config prd -- npm run assets:sync:r2
 *   … -- --prefix images/archive   # limit to a subset
 */
import { readdir, readFile } from "node:fs/promises";
import { extname, join } from "node:path";

import { presignS3Url } from "../src/modules/media/infrastructure/sigv4";

/** R2's S3-compatible API signs against the `auto` region. */
const R2_REGION = "auto";
const UPLOAD_TTL_SECONDS = 900;

/** Only these `public/` sub-trees are CDN-ized (cover art + brand); media/captions stay in-app. */
const SOURCE_DIRS = ["images", "brand"] as const;

const CONTENT_TYPES: Record<string, string> = {
  ".webp": "image/webp",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".ico": "image/x-icon",
  ".avif": "image/avif",
};

function fail(message: string): never {
  console.error(`[assets:sync] ${message}`);
  process.exit(1);
}

/** Walks `public/<dir>` recursively, collecting POSIX-style keys relative to `public/`. */
async function collect(root: string, dir: string, out: string[]): Promise<void> {
  const entries = await readdir(join(root, dir), { withFileTypes: true });

  for (const entry of entries) {
    const rel = `${dir}/${entry.name}`;

    if (entry.isDirectory()) {
      await collect(root, rel, out);
    } else if (entry.isFile()) {
      out.push(rel);
    }
  }
}

async function main(): Promise<void> {
  const dryRun = process.argv.includes("--dry-run");
  const prefixIndex = process.argv.indexOf("--prefix");
  const prefix = prefixIndex >= 0 ? process.argv[prefixIndex + 1] : undefined;

  const accountId = process.env.R2_ACCOUNT_ID?.trim();
  const accessKeyId = process.env.R2_ACCESS_KEY_ID?.trim();
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY?.trim();
  const bucket = process.env.R2_BUCKET?.trim();

  if (!accountId || !accessKeyId || !secretAccessKey || !bucket) {
    fail("R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, and R2_BUCKET are required.");
  }

  const publicRoot = join(process.cwd(), "public");
  const found: string[] = [];

  for (const dir of SOURCE_DIRS) {
    await collect(publicRoot, dir, found);
  }

  const selected = found
    .filter((key) => CONTENT_TYPES[extname(key).toLowerCase()])
    .filter((key) => (prefix ? key.startsWith(prefix) : true))
    .sort();

  console.log(
    `[assets:sync] bucket=${bucket} files=${selected.length} dryRun=${dryRun}${prefix ? ` prefix=${prefix}` : ""}`,
  );

  let uploaded = 0;

  for (const key of selected) {
    const bytes = await readFile(join(publicRoot, key));
    const contentType = CONTENT_TYPES[extname(key).toLowerCase()];

    if (dryRun) {
      console.log(`[assets:sync] would upload ${key} (${bytes.byteLength} bytes, ${contentType})`);
      continue;
    }

    const url = presignS3Url({
      method: "PUT",
      endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
      bucket,
      key,
      region: R2_REGION,
      accessKeyId,
      secretAccessKey,
      expiresInSeconds: UPLOAD_TTL_SECONDS,
      contentType,
    });

    const response = await fetch(url, {
      method: "PUT",
      headers: { "content-type": contentType },
      // `Buffer` is accepted at runtime (Node/undici); the DOM `BodyInit` type is narrower.
      body: bytes as unknown as BodyInit,
    });

    if (!response.ok) {
      fail(`PUT failed (status ${response.status}) for ${bucket}/${key}`);
    }

    uploaded += 1;
    console.log(`[assets:sync] uploaded ${key} (${bytes.byteLength} bytes)`);
  }

  console.log(`[assets:sync] done — ${dryRun ? "dry-run" : `${uploaded} uploaded`}`);
}

main().catch((error: unknown) => {
  fail(error instanceof Error ? error.message : String(error));
});
