// @vitest-environment node
import { describe, expect, it, vi, beforeEach } from "vitest";

import { buildCdnDeliveryUrl } from "@/src/modules/media/application/hls-delivery";
import { createViewerBindingCookie } from "@/src/modules/media/application/media-viewer-binding";
import {
  handleRequest,
  type MediaBucket,
  type MediaBucketRange,
  type MediaEdgeContext,
  type MediaEdgeEnv,
} from "@/workers/media-edge/src/index";
import { MEDIA_VIEWER_COOKIE } from "@/workers/media-edge/src/media-token";

/**
 * Direct handler-level coverage for the paid-video edge (`§3.4` Phase 4). The Worker's `fetch`
 * handler is exported by name (`handleRequest`) and takes structural `MediaBucket`/`MediaEdgeContext`
 * types, so it drives here with fakes — no Cloudflare runtime. This is the gap the phase names:
 * token accept/reject, expiry, viewer binding (`M8`), the token-free cache key, single-range
 * handling, CORS with credentials, hardening headers, and 503 when the secret is unset.
 */

const SECRET = "edge-secret";
const BASE = "https://media.okkhor.io";
const KEY = "media/batch-1/asset-1/seg_000.ts";
const CONFIG = { mode: "cdn", baseUrl: BASE, tokenSecret: SECRET } as const;

/** A broker-signed edge URL for the fixture key, exactly as the HLS broker emits it. */
function signedUrl(options: { ttlSeconds?: number; viewer?: string } = {}): string {
  return buildCdnDeliveryUrl(CONFIG, KEY, options.ttlSeconds ?? 3600, Date.now(), options.viewer ?? "");
}

function viewerCookie(viewer: string): string {
  return createViewerBindingCookie(viewer, SECRET, 3600, Date.now());
}

type CacheStub = {
  store: Map<string, Response>;
  match: ReturnType<typeof vi.fn>;
  put: ReturnType<typeof vi.fn>;
};

function makeCache(): CacheStub {
  const store = new Map<string, Response>();
  return {
    store,
    match: vi.fn(async (request: Request) => store.get(request.url)),
    put: vi.fn(async (request: Request, response: Response) => {
      store.set(request.url, response);
    }),
  };
}

/** A fake R2 bucket: `get` returns a 4-byte object, honoring a single ranged read. */
function makeBucket(bytes = new Uint8Array([1, 2, 3, 4])) {
  return {
    get: vi.fn(async (_key: string, options?: { range?: MediaBucketRange }) => {
      const size = bytes.byteLength;
      let slice = bytes;
      if (options?.range) {
        const range = options.range;
        if ("suffix" in range) {
          slice = bytes.slice(Math.max(size - range.suffix, 0), size);
        } else {
          const end = range.length === undefined ? size - 1 : range.offset + range.length - 1;
          slice = bytes.slice(range.offset, end + 1);
        }
      }
      return {
        body: new Response(slice).body,
        size,
        httpEtag: '"etag-123"',
        httpMetadata: { contentType: "video/mp2t" },
      };
    }),
  };
}

let bucket: ReturnType<typeof makeBucket>;
let cache: CacheStub;
let pending: Promise<unknown>[];
let ctx: MediaEdgeContext;
let env: MediaEdgeEnv;

/** Awaits the fire-and-forget `waitUntil` work the handler scheduled (the cache write). */
async function settle(): Promise<void> {
  await Promise.all(pending);
}

beforeEach(() => {
  bucket = makeBucket();
  cache = makeCache();
  pending = [];
  (globalThis as unknown as { caches: unknown }).caches = { default: cache };
  ctx = { waitUntil: (promise) => void pending.push(promise) };
  env = { MEDIA_BUCKET: bucket as unknown as MediaBucket, MEDIA_CDN_TOKEN_SECRET: SECRET };
});

describe("media edge — delivery token gate", () => {
  it("serves a valid unbound token with hardening and cache headers", async () => {
    const response = await handleRequest(new Request(signedUrl()), env, ctx);

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("video/mp2t");
    expect(response.headers.get("cache-control")).toBe("public, max-age=3600, immutable");
    expect(response.headers.get("etag")).toBe('"etag-123"');
    expect(response.headers.get("accept-ranges")).toBe("bytes");
    expect(response.headers.get("content-length")).toBe("4");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(response.headers.get("content-security-policy")).toBe("default-src 'none'; sandbox");

    await settle();
    expect(cache.put).toHaveBeenCalledTimes(1);
  });

  it("refuses a request with no token, a forged signature, or an expired token (403)", async () => {
    const noToken = await handleRequest(new Request(`${BASE}/${KEY}`), env, ctx);
    expect(noToken.status).toBe(403);

    const forged = new URL(signedUrl());
    forged.searchParams.set("signature", "AAAA");
    expect((await handleRequest(new Request(forged.toString()), env, ctx)).status).toBe(403);

    const expired = await handleRequest(new Request(signedUrl({ ttlSeconds: -10 })), env, ctx);
    expect(expired.status).toBe(403);

    // No valid-token path reads the bucket.
    expect(bucket.get).not.toHaveBeenCalled();
  });

  it("refuses with 503 before anything else when the secret is unset or blank", async () => {
    const unset = await handleRequest(new Request(signedUrl()), { MEDIA_BUCKET: bucket }, ctx);
    expect(unset.status).toBe(503);

    const blank = await handleRequest(
      new Request(signedUrl()),
      { MEDIA_BUCKET: bucket, MEDIA_CDN_TOKEN_SECRET: "" },
      ctx,
    );
    expect(blank.status).toBe(503);
  });

  it("404s an empty object key", async () => {
    const response = await handleRequest(new Request(`${BASE}/`), env, ctx);

    expect(response.status).toBe(404);
  });
});

describe("media edge — viewer binding (`M8`)", () => {
  const viewer = "user-1:device-1";

  it("accepts a bound token only when the viewer cookie carries the same viewer", async () => {
    const ok = await handleRequest(
      new Request(signedUrl({ viewer }), { headers: { cookie: `${MEDIA_VIEWER_COOKIE}=${viewerCookie(viewer)}` } }),
      env,
      ctx,
    );
    expect(ok.status).toBe(200);

    const noCookie = await handleRequest(new Request(signedUrl({ viewer })), env, ctx);
    expect(noCookie.status).toBe(403);

    const other = await handleRequest(
      new Request(signedUrl({ viewer }), {
        headers: { cookie: `${MEDIA_VIEWER_COOKIE}=${viewerCookie("user-2:device-9")}` },
      }),
      env,
      ctx,
    );
    expect(other.status).toBe(403);
  });

  it("accepts an unbound (free) token regardless of the viewer cookie", async () => {
    const response = await handleRequest(
      new Request(signedUrl(), { headers: { cookie: `${MEDIA_VIEWER_COOKIE}=${viewerCookie("user-9:device-9")}` } }),
      env,
      ctx,
    );

    expect(response.status).toBe(200);
  });
});

describe("media edge — cache", () => {
  it("keys the cache on the token-free path and serves a repeat request without rereading R2", async () => {
    await handleRequest(new Request(signedUrl()), env, ctx);
    await settle();

    const [cacheKey] = cache.put.mock.calls[0] as [Request, Response];
    expect(cacheKey.url).toBe(`${BASE}/${KEY}`);
    expect(cacheKey.url).not.toContain("signature");

    const readsAfterFirst = bucket.get.mock.calls.length;
    expect(readsAfterFirst).toBe(1);

    // A different (still valid) token for the same path must hit the shared edge copy.
    const second = await handleRequest(new Request(signedUrl({ ttlSeconds: 1200 })), env, ctx);
    expect(second.status).toBe(200);
    expect(bucket.get.mock.calls.length).toBe(readsAfterFirst);
  });
});

describe("media edge — ranged delivery", () => {
  it("answers a single offset range with 206 and a Content-Range, and does not cache it", async () => {
    const response = await handleRequest(
      new Request(signedUrl(), { headers: { range: "bytes=0-1" } }),
      env,
      ctx,
    );

    expect(response.status).toBe(206);
    expect(response.headers.get("content-range")).toBe("bytes 0-1/4");
    expect(response.headers.get("content-length")).toBe("2");
    expect(bucket.get).toHaveBeenCalledWith(KEY, { range: { offset: 0, length: 2 } });

    await settle();
    expect(cache.put).not.toHaveBeenCalled();
  });

  it("answers a suffix range from the object tail", async () => {
    const response = await handleRequest(
      new Request(signedUrl(), { headers: { range: "bytes=-2" } }),
      env,
      ctx,
    );

    expect(response.status).toBe(206);
    expect(response.headers.get("content-range")).toBe("bytes 2-3/4");
    expect(bucket.get).toHaveBeenCalledWith(KEY, { range: { suffix: 2 } });
  });

  it("falls back to a full read for a multi-range or malformed header", async () => {
    const multi = await handleRequest(new Request(signedUrl(), { headers: { range: "bytes=0-0,2-3" } }), env, ctx);

    expect(multi.status).toBe(200);
    expect(multi.headers.get("content-length")).toBe("4");
  });

  it("serves a ranged read from R2 even when a full copy is already cached", async () => {
    await handleRequest(new Request(signedUrl()), env, ctx);
    await settle();
    const readsAfterFull = bucket.get.mock.calls.length;

    // The Cache API cannot slice a stored body, so a ranged request must bypass the shared copy.
    const ranged = await handleRequest(new Request(signedUrl(), { headers: { range: "bytes=0-1" } }), env, ctx);
    expect(ranged.status).toBe(206);
    expect(ranged.headers.get("content-range")).toBe("bytes 0-1/4");
    expect(bucket.get.mock.calls.length).toBe(readsAfterFull + 1);
  });
});

describe("media edge — method + CORS", () => {
  it("answers HEAD with headers but no body", async () => {
    const response = await handleRequest(new Request(signedUrl(), { method: "HEAD" }), env, ctx);

    expect(response.status).toBe(200);
    expect(response.body).toBeNull();
    expect(response.headers.get("content-length")).toBe("4");
  });

  it("reflects an allowed origin with credentials and omits CORS for others", async () => {
    const allowed = await handleRequest(
      new Request(signedUrl(), { headers: { origin: "https://qa.okkhor.io" } }),
      env,
      ctx,
    );
    expect(allowed.headers.get("access-control-allow-origin")).toBe("https://qa.okkhor.io");
    // The player fetches paid segments with credentials (`M8`); the edge must allow it for allowed origins.
    expect(allowed.headers.get("access-control-allow-credentials")).toBe("true");
    expect(allowed.headers.get("vary")).toBe("Origin");

    const disallowed = await handleRequest(
      new Request(signedUrl(), { headers: { origin: "https://evil.example" } }),
      env,
      ctx,
    );
    expect(disallowed.headers.get("access-control-allow-origin")).toBeNull();
    expect(disallowed.headers.get("access-control-allow-credentials")).toBeNull();
  });

  it("answers an OPTIONS preflight with 204 and the CORS contract", async () => {
    const response = await handleRequest(
      new Request(`${BASE}/${KEY}`, { method: "OPTIONS", headers: { origin: "https://okkhor.io" } }),
      env,
      ctx,
    );

    expect(response.status).toBe(204);
    expect(response.headers.get("access-control-allow-origin")).toBe("https://okkhor.io");
    expect(response.headers.get("access-control-allow-methods")).toContain("OPTIONS");
  });

  it("serves signed assets/* keys with Content-Disposition attachment when download=1 and records Analytics Engine metrics", async () => {
    const writeDataPoint = vi.fn();
    const meteredEnv: MediaEdgeEnv = { ...env, MEDIA_METRICS: { writeDataPoint } };
    const assetKey = "assets/ep-1/asset-1/attention-notes.pdf";
    const assetUrl = new URL(buildCdnDeliveryUrl(CONFIG, assetKey, 3600, Date.now(), ""));
    assetUrl.searchParams.set("download", "1");
    assetUrl.searchParams.set("filename", "Attention Notes (v1).pdf");

    const response = await handleRequest(
      new Request(assetUrl.toString(), { headers: { "cf-ipcountry": "BD" } }),
      meteredEnv,
      ctx,
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("content-disposition")).toBe(
      'attachment; filename="Attention_Notes__v1_.pdf"',
    );
    expect(writeDataPoint).toHaveBeenCalledTimes(1);
    expect(writeDataPoint).toHaveBeenCalledWith({
      blobs: ["assets", "assets/ep-1/asset-1", "BD", "MISS"],
      doubles: [4, 0],
      indexes: ["assets/ep-1/asset-1"],
    });
  });
});
