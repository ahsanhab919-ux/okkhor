/**
 * The media-ingestion configuration, resolved from the environment with documented defaults
 * (`docs/configuration.md`). The defaults live here, once, and the driver selectors and the
 * ingestion policy both read through these resolvers.
 */
export type MediaRepositoryDriver = "auto" | "memory" | "postgres";
export type MediaObjectDriver = "auto" | "memory" | "r2";

/** 2 GiB — the per-file ceiling the ingestion workbench advertises. */
const DEFAULT_MAX_UPLOAD_BYTES = 2_147_483_648;
const DEFAULT_UPLOAD_URL_TTL_SECONDS = 900;

function readPositiveInteger(value: string | undefined, fallback: number): number {
  const parsed = Number.parseInt(value ?? "", 10);

  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

/** `auto` resolves by environment; `memory` and `postgres` force that repository. */
export function resolveMediaRepositoryDriver(): MediaRepositoryDriver {
  const driver = process.env.MEDIA_STORAGE_DRIVER;

  return driver === "memory" || driver === "postgres" ? driver : "auto";
}

/** `auto` resolves by environment; `memory` and `r2` force that object store. */
export function resolveMediaObjectDriver(): MediaObjectDriver {
  const driver = process.env.MEDIA_OBJECT_DRIVER;

  return driver === "memory" || driver === "r2" ? driver : "auto";
}

/** The largest single file the platform accepts, in bytes. */
export function resolveMediaMaxUploadBytes(): number {
  return readPositiveInteger(process.env.MEDIA_MAX_UPLOAD_BYTES, DEFAULT_MAX_UPLOAD_BYTES);
}

/** How long a presigned upload URL stays valid, in seconds. */
export function resolveMediaUploadUrlTtlSeconds(): number {
  return readPositiveInteger(process.env.MEDIA_UPLOAD_URL_TTL_SECONDS, DEFAULT_UPLOAD_URL_TTL_SECONDS);
}

export type R2Config = {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
  /** The CDN base URL for public delivery, when the bucket is fronted publicly. */
  publicBaseUrl?: string;
};

/**
 * The R2 credentials, or `undefined` when the environment does not configure a complete set. The
 * R2 object driver is only selected when this resolves, so an incomplete configuration simply
 * leaves the driver unselected rather than failing at request time.
 */
export function resolveR2Config(): R2Config | undefined {
  const accountId = process.env.R2_ACCOUNT_ID?.trim();
  const accessKeyId = process.env.R2_ACCESS_KEY_ID?.trim();
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY?.trim();
  const bucket = process.env.R2_BUCKET?.trim();

  if (!accountId || !accessKeyId || !secretAccessKey || !bucket) {
    return undefined;
  }

  const publicBaseUrl = process.env.R2_PUBLIC_BASE_URL?.trim();

  return {
    accountId,
    accessKeyId,
    secretAccessKey,
    bucket,
    publicBaseUrl: publicBaseUrl && publicBaseUrl.length > 0 ? publicBaseUrl.replace(/\/+$/, "") : undefined,
  };
}
