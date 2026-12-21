/**
 * Okkhor paid-video edge.
 *
 * Fronts the private R2 media bucket on the media/video host and refuses any request that does not
 * carry a live, broker-issued signature. The application (the HLS broker) stays out of the byte
 * path: it signs each storage key with an HMAC over `<key>\n<expires>\n<viewer>` and hands the URL
 * to the player; this Worker recomputes that token and only then reads R2. The response is cached at
 * the edge under a token-free cache key, so every viewer of a segment shares one cached copy.
 *
 * Viewer binding (`M8`): a members-only token is signed with the viewer (`"<userId>:<deviceId>"`)
 * the signed viewer cookie carries, so a copied playlist URL fails here unless the requester holds
 * the same cookie. Free delivery keeps the unbound form (`viewer === ""`); an unbound token is
 * accepted regardless of the cookie, so a signed-in member watching a free sample still plays.
 *
 * Contract: docs/security/media-delivery-hardening.md ("Paid-video CDN delivery").
 */

import {
  constantTimeEqual,
  mediaDeliveryToken,
  MEDIA_VIEWER_COOKIE,
  readCookie,
  verifyViewerCookie,
} from "./media-token";
import { ViewerSessionDO } from "./viewer-session-do";

export { ViewerSessionDO };

/**
 * The private R2 object the edge reads. Structural — not the ambient `R2Bucket` from
 * `@cloudflare/workers-types` — so this module also type-checks under the application's `tsconfig`,
 * which deliberately excludes `workers/**` (`tsconfig.json`). That keeps the `fetch` handler
 * directly unit-testable from `tests/` without leaking Cloudflare runtime globals into the app
 * program.
 */
export interface MediaBucketObject {
  body: ReadableStream | null;
  size: number;
  httpEtag: string;
  httpMetadata?: { contentType?: string };
}

/** A single-range request, exactly as R2's `get` accepts it. */
export type MediaBucketRange = { offset: number; length?: number } | { suffix: number };

export interface MediaBucket {
  get(key: string, options?: { range?: MediaBucketRange }): Promise<MediaBucketObject | null>;
}

/** The subset of the Workers Cache API (`caches.default`) the edge uses. */
export interface MediaEdgeCache {
  match(request: Request): Promise<Response | undefined>;
  put(request: Request, response: Response): Promise<void>;
}

/** The Worker execution context; only the member the edge uses. */
export interface MediaEdgeContext {
  waitUntil(promise: Promise<unknown>): void;
}

/** Minimal structural interface for Cloudflare Workers Analytics Engine dataset writes. */
export interface MediaAnalyticsDataset {
  writeDataPoint(point: { blobs?: string[]; doubles?: number[]; indexes?: string[] }): void;
}

/** Minimal structural interface for the SQLite Durable Object namespace (`ViewerSessionDO`). */
export interface ViewerSessionNamespace {
  idFromName(name: string): unknown;
  get(id: unknown): { fetch(request: Request): Promise<Response> };
}

export interface MediaEdgeEnv {
  /** The private R2 bucket holding media objects (`media/<batch>/<asset>/...` & `assets/<episode>/<asset>/...`). */
  MEDIA_BUCKET: MediaBucket;
  /** Shared secret; the same value the HLS broker signs with (`MEDIA_CDN_TOKEN_SECRET`). Absent or
   * blank means the edge is unconfigured and refuses every request (503). */
  MEDIA_CDN_TOKEN_SECRET?: string;
  /** Optional Analytics Engine dataset for zero-DB-load watch-time & asset-download metering. */
  MEDIA_METRICS?: MediaAnalyticsDataset;
  /** Optional SQLite Durable Object namespace enforcing per-user concurrent stream limits. */
  VIEWER_SESSIONS?: ViewerSessionNamespace;
}

/** The Workers runtime exposes the Cache API as a global; declared locally so this module
 * type-checks with or without `@cloudflare/workers-types` in the program. */
declare const caches: { default: MediaEdgeCache };

const HARDENING_HEADERS: Record<string, string> = {
  "X-Content-Type-Options": "nosniff",
  "Content-Security-Policy": "default-src 'none'; sandbox",
};

/** App origins allowed to fetch paid bytes (mirrors the bucket CORS contract). */
const ALLOWED_ORIGINS = new Set([
  "https://okkhor.io",
  "https://www.okkhor.io",
  "https://qa.okkhor.io",
  "http://localhost:3000",
]);

const CACHE_SECONDS = 3600;

function sanitizeDownloadFilename(raw: string): string {
  const base = raw.split("/").pop() ?? "download";
  const cleaned = base.replace(/[^a-zA-Z0-9._-]/g, "_").replace(/^_+/, "").slice(0, 120);
  return cleaned.length > 0 ? cleaned : "download";
}

function applyDownloadHeader(headers: Headers, rawKey: string, url: URL): void {
  if (!rawKey.startsWith("assets/") || url.searchParams.get("download") !== "1") {
    return;
  }
  const requested = url.searchParams.get("filename") ?? rawKey;
  headers.set("Content-Disposition", `attachment; filename="${sanitizeDownloadFilename(requested)}"`);
}

function recordMediaMetric(
  env: MediaEdgeEnv,
  request: Request,
  rawKey: string,
  bytes: number,
  isPaid: boolean,
  cacheStatus: "HIT" | "MISS",
): void {
  if (!env.MEDIA_METRICS) return;
  try {
    const parts = rawKey.split("/");
    const prefix = parts[0] || "unknown";
    const assetGroup = parts.slice(0, 3).join("/") || rawKey;
    const country = request.headers.get("cf-ipcountry") ?? "XX";
    env.MEDIA_METRICS.writeDataPoint({
      blobs: [prefix, assetGroup, country, cacheStatus],
      doubles: [bytes, isPaid ? 1 : 0],
      indexes: [assetGroup.slice(0, 96)],
    });
  } catch {
    // Metering must never interfere with media delivery.
  }
}

type RangeSpec = { offset: number; length?: number } | { suffix: number };

/** Reflects the request origin back when it is an allowed app origin. */
function corsHeaders(request: Request): Record<string, string> {
  const origin = request.headers.get("Origin");
  if (origin === null || !ALLOWED_ORIGINS.has(origin)) {
    return {};
  }
  return {
    "Access-Control-Allow-Origin": origin,
    // Viewer binding (`M8`): the player fetches paid segments with credentials so the signed viewer
    // cookie rides along; a credentialed CORS request is only readable when the response allows it.
    "Access-Control-Allow-Credentials": "true",
    "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
    "Access-Control-Allow-Headers": "Range, If-None-Match",
    "Access-Control-Expose-Headers": "Content-Length, Content-Range, Accept-Ranges, ETag",
    Vary: "Origin",
  };
}

function deny(status: number, message: string, request: Request): Response {
  return new Response(message, {
    status,
    headers: { ...HARDENING_HEADERS, "Cache-Control": "no-store", ...corsHeaders(request) },
  });
}

/** Parses a single-range `bytes=` header. Multi-range and malformed values fall back to a full read. */
function parseRange(header: string | null): RangeSpec | undefined {
  if (header === null) {
    return undefined;
  }
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (match === null) {
    return undefined;
  }
  const [, startRaw, endRaw] = match;
  if (startRaw === "" && endRaw === "") {
    return undefined;
  }
  if (startRaw === "") {
    const suffix = Number.parseInt(endRaw, 10);
    return Number.isFinite(suffix) && suffix > 0 ? { suffix } : undefined;
  }
  const offset = Number.parseInt(startRaw, 10);
  if (!Number.isFinite(offset)) {
    return undefined;
  }
  if (endRaw === "") {
    return { offset };
  }
  const end = Number.parseInt(endRaw, 10);
  if (!Number.isFinite(end) || end < offset) {
    return undefined;
  }
  return { offset, length: end - offset + 1 };
}

const worker = {
  async fetch(request: Request, env: MediaEdgeEnv, ctx: MediaEdgeContext): Promise<Response> {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders(request) });
    }

    if (env.MEDIA_CDN_TOKEN_SECRET === undefined || env.MEDIA_CDN_TOKEN_SECRET === "") {
      return deny(503, "Unavailable", request);
    }

    const url = new URL(request.url);

    // Internal authenticated RPC bridge for Pillar 3 SQLite Durable Object (`ViewerSessionDO`).
    if (url.pathname.startsWith("/__viewer-session/")) {
      const providedSecret = request.headers.get("x-media-edge-secret") ?? "";
      if (!constantTimeEqual(providedSecret, env.MEDIA_CDN_TOKEN_SECRET)) {
        return deny(403, "Forbidden", request);
      }
      if (!env.VIEWER_SESSIONS) {
        return deny(503, "ViewerSessionDO not configured", request);
      }
      const userId = url.searchParams.get("userId")?.trim();
      if (!userId) {
        return deny(400, "Missing userId", request);
      }
      const actionPath = url.pathname.replace(/^\/__viewer-session/, "") || "/status";
      const stub = env.VIEWER_SESSIONS.get(env.VIEWER_SESSIONS.idFromName(userId));
      return stub.fetch(
        new Request(`https://viewer-session.internal${actionPath}`, {
          method: request.method,
          headers: request.headers,
          body: request.method === "GET" || request.method === "HEAD" ? undefined : request.body,
        }),
      );
    }

    const rawKey = decodeURIComponent(url.pathname.replace(/^\/+/, ""));
    if (rawKey.length === 0) {
      return deny(404, "Not found", request);
    }

    const expiresParam = url.searchParams.get("expires");
    const signature = url.searchParams.get("signature");
    if (expiresParam === null || signature === null) {
      return deny(403, "Forbidden", request);
    }

    const expires = Number.parseInt(expiresParam, 10);
    const now = Math.floor(Date.now() / 1000);
    if (!Number.isFinite(expires) || expires < now) {
      return deny(403, "Forbidden", request);
    }

    const expected = await mediaDeliveryToken(rawKey, expires, "", env.MEDIA_CDN_TOKEN_SECRET);

    // Viewer binding (`M8`): a members-only token is signed with the viewer the signed viewer cookie
    // carries, so a copied URL validates only for the device holding that cookie. An unbound (free)
    // token still validates for anyone, and a member watching a free sample is unaffected — the
    // unbound form is accepted regardless of the cookie. Neither form is forgeable without the
    // secret, so accepting both never downgrades a bound token.
    const viewer = await verifyViewerCookie(
      readCookie(request.headers.get("Cookie"), MEDIA_VIEWER_COOKIE),
      env.MEDIA_CDN_TOKEN_SECRET,
      now,
    );
    const bound =
      viewer === null ? expected : await mediaDeliveryToken(rawKey, expires, viewer, env.MEDIA_CDN_TOKEN_SECRET);

    const unboundMatch = constantTimeEqual(expected, signature);
    const boundMatch = constantTimeEqual(bound, signature);
    if (!unboundMatch && !boundMatch) {
      return deny(403, "Forbidden", request);
    }
    const isPaid = boundMatch && !unboundMatch;

    // The shared edge copy holds the whole object and is keyed on the path only (token stripped), so
    // every viewer of a segment shares one copy. A ranged read is served from R2 instead — the Cache
    // API cannot slice a stored body, so serving the full cached object to a `Range` request would
    // answer 200 where the client asked for a 206.
    const range = parseRange(request.headers.get("Range"));
    const cacheKey = new Request(`${url.origin}${url.pathname}`, { method: "GET" });
    const cache = caches.default;

    if (range === undefined) {
      const cached = await cache.match(cacheKey);
      if (cached !== undefined) {
        // The cached copy is shared across viewers and origins, so CORS is recomputed for this request
        // rather than inherited: a stored `Access-Control-Allow-Origin` for one origin must not leak to
        // a request from another.
        const headers = new Headers(cached.headers);
        for (const name of [...headers.keys()]) {
          if (name.startsWith("access-control-") || name === "vary") {
            headers.delete(name);
          }
        }
        for (const [name, value] of Object.entries(corsHeaders(request))) {
          headers.set(name, value);
        }
        applyDownloadHeader(headers, rawKey, url);
        const cachedBytes = Number.parseInt(headers.get("Content-Length") ?? "0", 10) || 0;
        recordMediaMetric(env, request, rawKey, cachedBytes, isPaid, "HIT");
        return new Response(cached.body, { status: cached.status, headers });
      }
    }

    const object = await env.MEDIA_BUCKET.get(rawKey, range === undefined ? undefined : { range });

    if (object === null) {
      return deny(404, "Not found", request);
    }

    const headers = new Headers(HARDENING_HEADERS);
    headers.set("Content-Type", object.httpMetadata?.contentType ?? "application/octet-stream");
    headers.set("Cache-Control", `public, max-age=${CACHE_SECONDS}, immutable`);
    headers.set("ETag", object.httpEtag);
    headers.set("Accept-Ranges", "bytes");
    for (const [name, value] of Object.entries(corsHeaders(request))) {
      headers.set(name, value);
    }

    let status = 200;
    if (range !== undefined) {
      let start: number;
      let end: number;
      if ("suffix" in range) {
        start = Math.max(object.size - range.suffix, 0);
        end = object.size - 1;
      } else {
        start = range.offset;
        end = range.length === undefined ? object.size - 1 : range.offset + range.length - 1;
      }
      headers.set("Content-Range", `bytes ${start}-${end}/${object.size}`);
      headers.set("Content-Length", String(end - start + 1));
      status = 206;
    } else {
      headers.set("Content-Length", String(object.size));
    }

    const body = request.method === "HEAD" ? null : object.body;
    const response = new Response(body, { status, headers });

    if (request.method === "GET" && range === undefined) {
      ctx.waitUntil(cache.put(cacheKey, response.clone()));
    }

    const servedBytes = Number.parseInt(headers.get("Content-Length") ?? "0", 10) || object.size;
    recordMediaMetric(env, request, rawKey, servedBytes, isPaid, "MISS");

    if (rawKey.startsWith("assets/") && url.searchParams.get("download") === "1") {
      const downloadHeaders = new Headers(headers);
      applyDownloadHeader(downloadHeaders, rawKey, url);
      return new Response(response.body, { status, headers: downloadHeaders });
    }

    return response;
  },
};

/**
 * The edge request handler, exported by name so `tests/` can drive it directly with a fake bucket,
 * a fake `caches.default`, and a `waitUntil` spy — no Cloudflare runtime required.
 */
export const handleRequest = worker.fetch;

export default worker;
