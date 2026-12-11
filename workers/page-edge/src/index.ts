import { formatCacheStatus } from "@platform/cache-status";
import { normalizeCacheKey } from "@platform/edge-cache-key";
import { classifyLane } from "@platform/route-lane";

import { artifactKey, artifactResponse } from "./artifact";
import { logEdgeFailure, responseWithHeader, serveWithOriginFallback } from "./fail-open";
import { injectNonce } from "./nonce";
import { decide } from "./routing";

interface Env {
  PAGE_BUCKET: R2Bucket;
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

/**
 * The page-edge Worker (`cacheable-public-surface.md` §6, §8). It serves the R2 delivery artifact
 * for the cacheable lanes and proxies every other request to origin — the fall-open branch is the
 * default, so the Worker is an optimization that can never be the availability bottleneck (§6.2).
 */
export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    if (request.method !== "GET" && request.method !== "HEAD") return fetch(request);

    const url = new URL(request.url);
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
    if (decision.kind === "origin") return fetch(request);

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
        const cacheKey = new Request(`https://${normalized.key}`, { method: "GET" });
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
