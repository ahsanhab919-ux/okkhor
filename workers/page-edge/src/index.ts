import { formatCacheStatus } from "@platform/cache-status";
import { normalizeCacheKey } from "@platform/edge-cache-key";
import { classifyLane } from "@platform/route-lane";

import { artifactKey, artifactResponse } from "./artifact";
import { injectNonce } from "./nonce";
import { decide } from "./routing";

interface Env {
  PAGE_BUCKET: R2Bucket;
  CSP_MODE: "off" | "report-only" | "enforce";
  CSP_ORIGINS: string;
  SESSION_COOKIE_NAME: string;
  HOME_PATH: string;
  MEMBER_TOPICS_PATH: string;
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
    const decision = decide(normalized.pathname, hasSessionCookie, env);
    if (decision.kind === "redirect") {
      return new Response(null, { status: 307, headers: { Location: decision.to, "Cache-Control": "private, no-store" } });
    }
    if (decision.kind === "origin") return fetch(request);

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
      if (!object) return fetch(request); // fail open: no artifact, origin answers (§6.2)
      response = artifactResponse(object, lane, normalized.pathname, request);
      ctx.waitUntil(cache.put(cacheKey, response.clone()));
      status = "MISS";
    }

    const out = await injectNonce(response, request, env);
    out.headers.set("x-ok-cache", formatCacheStatus({ lane, status }));
    return out;
  },
};
