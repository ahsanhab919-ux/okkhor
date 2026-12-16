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

/**
 * Where paid HLS bytes are delivered from (`§4.2`; ROADMAP §6 "Playback hosting"). With a CDN host
 * and token secret configured, the broker signs segment URLs onto the Cloudflare edge in front of the
 * R2 bucket; without them it falls back to a direct presigned R2 GET, so local, CI, and any CDN-less
 * environment behave exactly as before. `presign` is the default so a missing CDN config is inert.
 */
export type MediaDeliveryConfig =
  | { mode: "presign" }
  | { mode: "cdn"; baseUrl: string; tokenSecret: string };

export function resolveMediaDeliveryConfig(): MediaDeliveryConfig {
  const baseUrl = process.env.MEDIA_CDN_BASE_URL?.trim();
  const tokenSecret = process.env.MEDIA_CDN_TOKEN_SECRET?.trim();

  if (!baseUrl || !tokenSecret) {
    return { mode: "presign" };
  }

  return { mode: "cdn", baseUrl: baseUrl.replace(/\/+$/, ""), tokenSecret };
}

/**
 * The parent domain the signed viewer-binding cookie is scoped to (`M8`), or `undefined` for a
 * host-only cookie. In production the app runs on `okkhor.io` and paid bytes are served from
 * `media.okkhor.io`, so the cookie must be scoped to `.okkhor.io` for the edge to read it; a
 * host-only cookie is the safe default everywhere else.
 */
export function resolveMediaViewerCookieDomain(): string | undefined {
  const domain = process.env.MEDIA_VIEWER_COOKIE_DOMAIN?.trim();

  return domain && domain.length > 0 ? domain : undefined;
}

/**
 * The Cloudflare Stream credentials, or `undefined` when the environment does not configure a complete
 * set (hybrid spec §7). The Stream lane is only available when this resolves, so an unconfigured
 * environment leaves the lane dark rather than failing at request time. `signingKey` is the PKCS#8 RSA
 * private key (PEM) minted from `POST /accounts/{account_id}/stream/keys` and `signingKeyId` is the
 * `kid` returned alongside it.
 */
export type StreamConfig = {
  accountId: string;
  apiToken: string;
  signingKeyId: string;
  signingKey: string;
  /** The Stream customer code, i.e. the `customer-<code>.cloudflarestream.com` player host. */
  customerCode: string;
  webhookSecret: string;
};

export function resolveStreamConfig(): StreamConfig | undefined {
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID?.trim();
  const apiToken = process.env.CLOUDFLARE_STREAM_API_TOKEN?.trim();
  const signingKeyId = process.env.CLOUDFLARE_STREAM_SIGNING_KEY_ID?.trim();
  const signingKey = process.env.CLOUDFLARE_STREAM_SIGNING_KEY?.trim();
  const customerCode = process.env.CLOUDFLARE_STREAM_CUSTOMER_CODE?.trim();
  const webhookSecret = process.env.CLOUDFLARE_STREAM_WEBHOOK_SECRET?.trim();

  if (!accountId || !apiToken || !signingKeyId || !signingKey || !customerCode || !webhookSecret) {
    return undefined;
  }

  return { accountId, apiToken, signingKeyId, signingKey, customerCode, webhookSecret };
}
