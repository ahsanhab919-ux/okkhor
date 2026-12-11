/**
 * Okkhor paid-video edge.
 *
 * Fronts the private R2 media bucket on the media/video host and refuses any request that does not
 * carry a live, broker-issued signature. The application (the HLS broker) stays out of the byte
 * path: it signs each storage key with an HMAC over `<key>\n<expires>` and hands the URL to the
 * player; this Worker recomputes that token and only then reads R2. The response is cached at the
 * edge under a token-free cache key, so every viewer of a segment shares one cached copy.
 *
 * Contract: docs/security/media-delivery-hardening.md ("Paid-video CDN delivery").
 */

interface Env {
  /** The private R2 bucket holding media objects (`media/<batch>/<asset>/...`). */
  MEDIA_BUCKET: R2Bucket;
  /** Shared secret; the same value the HLS broker signs with (`MEDIA_CDN_TOKEN_SECRET`). */
  MEDIA_CDN_TOKEN_SECRET: string;
}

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

type RangeSpec = { offset: number; length?: number } | { suffix: number };

function base64url(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** base64url(HMAC-SHA256(secret, `${key}\n${expires}`)) — the token the broker issues. */
async function tokenFor(key: string, expires: number, secret: string): Promise<string> {
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const mac = await crypto.subtle.sign("HMAC", cryptoKey, new TextEncoder().encode(`${key}\n${expires}`));
  return base64url(mac);
}

/** Constant-time comparison; both operands are base64url of a fixed-length digest. */
function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) {
    return false;
  }
  let mismatch = 0;
  for (let i = 0; i < a.length; i += 1) {
    mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return mismatch === 0;
}

/** Reflects the request origin back when it is an allowed app origin. */
function corsHeaders(request: Request): Record<string, string> {
  const origin = request.headers.get("Origin");
  if (origin === null || !ALLOWED_ORIGINS.has(origin)) {
    return {};
  }
  return {
    "Access-Control-Allow-Origin": origin,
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

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders(request) });
    }

    if (env.MEDIA_CDN_TOKEN_SECRET === undefined || env.MEDIA_CDN_TOKEN_SECRET === "") {
      return deny(503, "Unavailable", request);
    }

    const url = new URL(request.url);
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

    const expected = await tokenFor(rawKey, expires, env.MEDIA_CDN_TOKEN_SECRET);
    if (!constantTimeEqual(expected, signature)) {
      return deny(403, "Forbidden", request);
    }

    // Cache key is the path only (token stripped), so every viewer of a segment shares one copy.
    const cacheKey = new Request(`${url.origin}${url.pathname}`, { method: "GET" });
    const cache = caches.default;

    const cached = await cache.match(cacheKey);
    if (cached !== undefined) {
      return new Response(cached.body, {
        status: cached.status,
        headers: { ...Object.fromEntries(cached.headers), ...corsHeaders(request) },
      });
    }

    const range = parseRange(request.headers.get("Range"));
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

    return response;
  },
};
