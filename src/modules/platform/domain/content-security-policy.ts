/**
 * The Content-Security-Policy the edge middleware attaches to every document response (SP4 §6.2,
 * D-1/D-2). A nonce defeats `unsafe-inline` where hashes cannot enumerate the App Router's bootstrap
 * scripts; the policy is emitted **report-only** by default so the real policy can be observed
 * against a live app before enforcement can break anything.
 */
export type CspMode = "off" | "report-only" | "enforce";

/** The QA media host already allow-listed in `next.config.ts` (`images.remotePatterns`). */
const QA_MEDIA_ORIGIN = "https://media-qa.okkhor.io";

/**
 * The SHA-256 of the static pre-paint theme script (`theme-script.tsx`), base64 per CSP §6.1. It is a
 * constant computed from the same static string the shell emits, never a per-request nonce, which is
 * what lets the inline script survive enforcing CSP inside a cached artifact
 * (`cacheable-public-surface.md` §7.3). A unit test pins it to `createHash("sha256").update(THEME_SCRIPT)`.
 */
export const THEME_SCRIPT_HASH = "sha256-lNg+2JEPvWtx+/IdrGMwdkbcaSaQj8FZDu2uteWspdQ=";

/** The CSP posture, defaulting to the non-breaking `report-only`. */
export function resolveCspMode(): CspMode {
  const value = process.env.CSP_MODE?.trim().toLowerCase();

  return value === "off" || value === "enforce" ? value : "report-only";
}

/** `Content-Security-Policy` when enforcing, `Content-Security-Policy-Report-Only` otherwise. */
export function contentSecurityPolicyHeaderName(mode: CspMode): string {
  return mode === "enforce" ? "Content-Security-Policy" : "Content-Security-Policy-Report-Only";
}

/**
 * The origins the policy must allow beyond `'self'`: the media CDN (`R2_PUBLIC_BASE_URL`, the paid-video
 * delivery host `MEDIA_CDN_BASE_URL`, and the QA media host) and the R2 S3 endpoint the ingestion
 * workbench `PUT`s bytes straight to (`https://<R2_ACCOUNT_ID>.r2.cloudflarestorage.com`).
 * De-duplicated; the QA host is always present.
 */
export function resolveCspOrigins(): string[] {
  const origins = new Set<string>([QA_MEDIA_ORIGIN]);

  const publicBaseUrl = process.env.R2_PUBLIC_BASE_URL?.trim();
  if (publicBaseUrl) {
    origins.add(publicBaseUrl.replace(/\/+$/, ""));
  }

  const deliveryBaseUrl = process.env.MEDIA_CDN_BASE_URL?.trim();
  if (deliveryBaseUrl) {
    origins.add(deliveryBaseUrl.replace(/\/+$/, ""));
  }

  const accountId = process.env.R2_ACCOUNT_ID?.trim();
  if (accountId) {
    origins.add(`https://${accountId}.r2.cloudflarestorage.com`);
  }

  return [...origins];
}

/**
 * The Cloudflare Stream origins the policy must allow when the Stream lane is configured (hybrid spec
 * §7). The customer code names the account's player host; the wildcards cover the delivery and player
 * subdomains Stream serves from. Empty when the lane is not configured, so a dark lane widens nothing.
 */
export function resolveStreamCspOrigins(): string[] {
  const customerCode = process.env.CLOUDFLARE_STREAM_CUSTOMER_CODE?.trim();

  if (!customerCode) {
    return [];
  }

  return [
    "https://*.cloudflarestream.com",
    "https://*.videodelivery.net",
    `https://customer-${customerCode}.cloudflarestream.com`,
  ];
}

/**
 * The full policy literal for one request, single-spaced and nonce-bound (SP4 §6.2).
 *
 * `origins` is a parameter because the edge Worker has no `process.env`: it supplies the origins from
 * its bindings while the origin takes the default, so both emit the same literal from this one
 * function (`cacheable-public-surface.md` §7.3). The default keeps every existing caller unchanged.
 */
export function buildContentSecurityPolicy(
  nonce: string,
  origins: readonly string[] = resolveCspOrigins(),
): string {
  const streamOrigins = resolveStreamCspOrigins();
  const originSuffix = origins.length > 0 ? ` ${origins.join(" ")}` : "";
  const streamSuffix = streamOrigins.length > 0 ? ` ${streamOrigins.join(" ")}` : "";

  const devScriptEval =
    typeof process !== "undefined" && process.env?.NODE_ENV === "development"
      ? " 'unsafe-eval'"
      : "";

  const turnstileEnabled =
    typeof process !== "undefined" && Boolean(process.env?.NEXT_PUBLIC_TURNSTILE_SITEKEY?.trim());
  const turnstileSuffix = turnstileEnabled ? " https://challenges.cloudflare.com" : "";

  const youtubeFrameSuffix =
    typeof process !== "undefined" &&
    (process.env?.ENABLE_YOUTUBE_EMBEDS === "1" || process.env?.SCHOLAR_OS_ENABLED === "1")
      ? " https://www.youtube-nocookie.com"
      : "";

  return [
    "default-src 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    "frame-ancestors 'self'",
    "form-action 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic' '${THEME_SCRIPT_HASH}'${devScriptEval}${turnstileSuffix}`,
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    `img-src 'self' data: blob:${originSuffix}${streamSuffix}`,
    `media-src 'self' blob:${originSuffix}${streamSuffix}`,
    "worker-src 'self' blob:",
    "font-src 'self' data: https://fonts.gstatic.com",
    `connect-src 'self'${originSuffix}${streamSuffix}`,
    `frame-src 'self'${streamSuffix}${youtubeFrameSuffix}${turnstileSuffix}`,
    "report-uri /api/csp-report",
  ].join("; ");
}
