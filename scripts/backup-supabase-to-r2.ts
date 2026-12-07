/**
 * Daily off-site logical backup (Framework Phase P3): `pg_dump -Fc` of the Supabase primary,
 * uploaded to the dedicated Cloudflare R2 DR bucket (`okkhor-db-dr`).
 *
 * The dump runs as the **owner** role (`MIGRATION_DATABASE_URL`) so RLS does not filter the export.
 * Uploads reuse the platform's hand-rolled SigV4 presigner, so no S3 SDK is required.
 *
 * Credentials: prefers `R2_DR_ACCESS_KEY_ID`/`R2_DR_SECRET_ACCESS_KEY` (an R2 token scoped to
 * `okkhor-db-dr` only), falling back to the media `R2_ACCESS_KEY_ID`/`R2_SECRET_ACCESS_KEY`.
 *
 * Staging-first rehearsal (no upload):
 *   doppler run --project okkhor --config stg -- npm run db:backup -- --dry-run
 * On a host without a local Postgres client, run pg_dump from a container:
 *   PG_DUMP_BIN=docker PG_DUMP_ARGS_PREFIX="run --rm -i postgres:17 pg_dump" npm run db:backup
 *
 * Scheduled in production by a systemd timer on the VPS (the Dockerfile `backup` stage carries its
 * own pg_dump) — see docs/runbooks/backup-restore.md.
 */
import { spawn } from "node:child_process";
import { createWriteStream } from "node:fs";
import { mkdir, readFile, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { presignS3Url } from "../src/modules/media/infrastructure/sigv4";
import { buildBackupObjectKey } from "../src/modules/platform/infrastructure/backup-object-key";

/** R2's S3-compatible API signs against the `auto` region. */
const R2_REGION = "auto";
const DEFAULT_DR_BUCKET = "okkhor-db-dr";
const UPLOAD_TTL_SECONDS = 3600;

function fail(message: string): never {
  console.error(`[db:backup] ${message}`);
  process.exit(1);
}

/** Streams `pg_dump -Fc` straight to `target`; rejects if the process exits non-zero. */
async function runPgDump(url: string, target: string): Promise<void> {
  const binary = process.env.PG_DUMP_BIN?.trim() || "pg_dump";
  const prefix = (process.env.PG_DUMP_ARGS_PREFIX ?? "").trim().split(/\s+/).filter(Boolean);
  const args = [
    ...prefix,
    "--format=custom",
    "--no-owner",
    "--no-privileges",
    // Only the application schema: Supabase-owned schemas (auth, graphql, pgbouncer, …) already
    // exist on any restore target and would collide under `--clean`.
    "--schema=public",
    "-d",
    url,
  ];

  await new Promise<void>((resolve, reject) => {
    const out = createWriteStream(target);
    const child = spawn(binary, args, { stdio: ["ignore", "pipe", "inherit"] });

    child.stdout.pipe(out);
    child.on("error", reject);
    child.on("close", (code) => {
      out.close();
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(`${binary} exited with code ${code}`));
      }
    });
  });
}

async function upload(bytes: Buffer, key: string): Promise<void> {
  const accountId = process.env.R2_ACCOUNT_ID?.trim();
  // Least privilege: prefer the DR-scoped token (Object Read & Write on `okkhor-db-dr` only) and
  // fall back to the media key so a single-token setup still works.
  const accessKeyId = process.env.R2_DR_ACCESS_KEY_ID?.trim() || process.env.R2_ACCESS_KEY_ID?.trim();
  const secretAccessKey =
    process.env.R2_DR_SECRET_ACCESS_KEY?.trim() || process.env.R2_SECRET_ACCESS_KEY?.trim();
  const bucket = process.env.R2_DR_BUCKET?.trim() || DEFAULT_DR_BUCKET;

  if (!accountId || !accessKeyId || !secretAccessKey) {
    fail(
      "R2_ACCOUNT_ID and R2 credentials are required to upload (R2_DR_ACCESS_KEY_ID/R2_DR_SECRET_ACCESS_KEY, or R2_ACCESS_KEY_ID/R2_SECRET_ACCESS_KEY).",
    );
  }

  const contentType = "application/octet-stream";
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
    fail(`R2 PUT failed (status ${response.status}) for ${bucket}/${key}`);
  }
}

async function main(): Promise<void> {
  const dryRun = process.argv.includes("--dry-run");
  const ownerUrl = process.env.MIGRATION_DATABASE_URL?.trim();

  if (!ownerUrl) {
    fail("MIGRATION_DATABASE_URL (owner connection) is required.");
  }

  const database = process.env.BACKUP_DATABASE_LABEL?.trim() || "okkhor-prod";
  const backupDir = process.env.BACKUP_DIR?.trim() || join(tmpdir(), "okkhor-backups");
  await mkdir(backupDir, { recursive: true });

  const key = buildBackupObjectKey({ database, at: new Date() });
  const target = join(backupDir, key.split("/").pop() as string);

  console.log(`[db:backup] dumping "${database}" → ${target}`);
  await runPgDump(ownerUrl, target);

  const { size } = await stat(target);
  if (size === 0) {
    fail("pg_dump produced an empty file.");
  }

  if (dryRun) {
    console.log(`[db:backup] dry-run: wrote ${size} bytes; upload skipped. Key would be ${key}`);
    return;
  }

  await upload(await readFile(target), key);
  console.log(`[db:backup] uploaded ${size} bytes → ${key}`);
}

main().catch((error: unknown) => {
  fail(error instanceof Error ? error.message : String(error));
});
