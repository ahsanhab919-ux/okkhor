import { formatCacheStatus } from "@platform/cache-status";
import { normalizeCacheKey } from "@platform/edge-cache-key";
import { classifyLane } from "@platform/route-lane";

import { artifactKey, artifactResponse } from "./artifact";
import { logEdgeFailure, responseWithHeader, serveWithOriginFallback } from "./fail-open";
import { injectNonce } from "./nonce";
import { decide } from "./routing";

interface Env {
  PAGE_BUCKET: R2Bucket;
  /** Workers KV namespace for <1ms global feature flags & revoked-session edge checks. */
  EDGE_CONFIG?: KVNamespace;
  CSP_MODE: "off" | "report-only" | "enforce";
  CSP_ORIGINS: string;
  SESSION_COOKIE_NAME: string;
  HOME_PATH: string;
  MEMBER_TOPICS_PATH: string;
  /**
   * The QA-only fail-open drill flag (§9b). Only the `qa-fault` deployment mode sets it to `"1"`
   * (`cloudflare.config.ts`), so a production deployment can never carry it. When set, the artifact
   * read throws and the existing origin fallback serves the request — proving the Worker is an
   * optimization that can never be the availability bottleneck.
   */
  OK_EDGE_FAULT_ARTIFACT?: string;
}

const CACHEABLE_LANES = new Set(["A", "B", "C"]);

const MAINTENANCE_BYPASS_PREFIXES = [
  "/api/health",
  "/admin-console",
  "/superadmin",
  "/_next/",
  "/.well-known/",
];

function isMaintenanceBypass(pathname: string): boolean {
  return MAINTENANCE_BYPASS_PREFIXES.some((prefix) => pathname.startsWith(prefix));
}

function maintenanceResponse(): Response {
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Okkhor — Scheduled Maintenance</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#040714;color:#f8fafc;font-family:system-ui,-apple-system,sans-serif;padding:24px;text-align:center}main{max-width:460px}h1{font-size:1.5rem;margin:0 0 12px}p{color:#94a3b8;line-height:1.6;margin:0 0 8px}</style></head><body><main><h1>অক্ষর · Okkhor</h1><p>We are performing brief scheduled maintenance to keep your archive fast and reliable.</p><p>সাময়িক রক্ষণাবেক্ষণ চলছে। কিছুক্ষণের মধ্যেই আমরা ফিরে আসছি।</p></main></body></html>`;
  return new Response(html, {
    status: 503,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "Retry-After": "300",
    },
  });
}

/**
 * The reserved path segment that namespaces the Worker's artifact cache.
 *
 * The Cache API (`caches.default`) and Cloudflare's zone cache are one URL-keyed store, and the
 * `cache:true` zone rule fills it from any cacheable `fetch()` subrequest. Keying the artifact by
 * the request URL therefore put the anonymous artifact in the very slot the origin passthrough
 * reads: a session-cookie or RSC request that `decide()` routed to origin was served the artifact
 * from its own `fetch()`, and an origin response could be read back as an artifact HIT — the two
 * variants contaminating each other (`cacheable-public-surface.md` §7.2). A segment no route serves
 * — and which the zone's private-prefix bypass excludes — keeps the namespaces apart.
 */
const ARTIFACT_CACHE_PREFIX = "__edge-artifact";

/** `<host><path>?<facets>` → the artifact's storage key, `<host>/__edge-artifact<path>?<facets>`. */
function artifactCacheKey(normalizedKey: string): string {
  const slash = normalizedKey.indexOf("/");
  const host = slash === -1 ? normalizedKey : normalizedKey.slice(0, slash);
  const rest = slash === -1 ? "" : normalizedKey.slice(slash);

  return `https://${host}/${ARTIFACT_CACHE_PREFIX}${rest}`;
}

/**
 * The page-edge Worker (`cacheable-public-surface.md` §6, §8). It serves the R2 delivery artifact
 * for the cacheable lanes and proxies every other request to origin — the fall-open branch is the
 * default, so the Worker is an optimization that can never be the availability bottleneck (§6.2).
 */
export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);

    // Canonical www -> apex redirect at the edge (<1ms, zero VPS hit).
    if (url.hostname === "www.okkhor.io") {
      url.hostname = "okkhor.io";
      return Response.redirect(url.toString(), 301);
    }

    // Optional KV-backed global maintenance kill-switch (60s edge RAM cache; fails open on KV error).
    if (env.EDGE_CONFIG && !isMaintenanceBypass(url.pathname)) {
      try {
        const mode = await env.EDGE_CONFIG.get("maintenance_mode", { cacheTtl: 60 });
        if (mode === "1") {
          return maintenanceResponse();
        }
      } catch {
        // Fail open: KV unavailability must never block normal traffic.
      }
    }

    if (request.method !== "GET" && request.method !== "HEAD") return fetch(request);

    const normalized = normalizeCacheKey(url);
    const lane = classifyLane(normalized.pathname);
    if (!CACHEABLE_LANES.has(lane)) return fetch(request);

    const hasSessionCookie = (request.headers.get("Cookie") ?? "")
      .split(";")
      .some((part) => part.trim().startsWith(`${env.SESSION_COOKIE_NAME}=`));
    // `RSC: 1` marks a client-side navigation or prefetch; the artifact is the HTML document, so
    // those must reach the app (this RSC request is never served from the edge).
    const isRscRequest = request.headers.get("RSC") === "1";
    const decision = decide(normalized.pathname, hasSessionCookie, env, isRscRequest);
    if (decision.kind === "redirect") {
      return new Response(null, { status: 307, headers: { Location: decision.to, "Cache-Control": "private, no-store" } });
    }
    if (decision.kind === "origin") {
      // §7.2: a session-cookie or RSC request is answered by the application, so its response must
      // never enter the shared edge cache — otherwise the next visitor, or this Worker's own
      // subrequest, is served it. `private, no-store` is what keeps it out.
      return responseWithHeader(await fetch(request), "Cache-Control", "private, no-store");
    }

    const fallbackContext = { pathname: normalized.pathname, lane };
    const result = await serveWithOriginFallback(
      fallbackContext,
      async () => {
        // §9b: the QA-only drill flag. Throwing here exercises the origin fallback below exactly as a
        // real R2 failure would; production never sets the flag.
        if (env.OK_EDGE_FAULT_ARTIFACT === "1") {
          throw new Error("OK_EDGE_FAULT_ARTIFACT drill: forcing the artifact read to fail");
        }

        const cache = caches.default;
        const cacheKey = new Request(artifactCacheKey(normalized.key), { method: "GET" });
        const cached = await cache.match(cacheKey);

        let response: Response;
        let status: "HIT" | "MISS";
        if (cached) {
          response = cached;
          status = "HIT";
        } else {
          const object = await env.PAGE_BUCKET.get(artifactKey(normalized.pathname));
          if (!object) return undefined;

          // The cache entry is always the full GET representation. Building it from the *incoming*
          // request let a HEAD write a body-less entry that every later GET was served as a HIT.
          response = artifactResponse(object, lane, normalized.pathname);
          ctx.waitUntil(
            cache.put(cacheKey, response.clone()).catch((error: unknown) => {
              logEdgeFailure(fallbackContext, "Edge cache fill failed; artifact was served.", error);
            }),
          );
          status = "MISS";
        }

        // A HEAD reply carries the artifact's headers and no body; it is never cached as such.
        if (request.method === "HEAD") {
          return {
            response: new Response(null, { status: response.status, headers: response.headers }),
            status,
          };
        }

        return { response: await injectNonce(response, request, env), status };
      },
      () => fetch(request),
    );

    if (result.kind === "origin") return result.response;

    return responseWithHeader(
      result.response,
      "x-ok-cache",
      formatCacheStatus({ lane, status: result.status }),
    );
  },
};
