// src/modules/platform/application/api-rate-limit.ts
import { createHash } from "node:crypto";
import { NextResponse } from "next/server";

import { getEphemeralStore } from "@/src/modules/platform/infrastructure/ephemeral-store";

/**
 * The general (non-auth) API rate limiter — the fine layer of the two-layer edge throttle (hybrid spec
 * §6.6, D7). The coarse per-IP layer is Cloudflare; this is the per-user/per-route layer that lives at
 * the origin because the `redis` client is Node-only.
 *
 * Every scope is `degrade`, not `fail-closed`: ADR-005 says losing the ephemeral store must degrade
 * behaviour rather than deny it, and this surface guards ordinary traffic (unlike the authentication
 * scopes in `auth-rate-limit.ts`, which stay `fail-closed` per audit L5).
 */
export const API_RATE_LIMITS = {
  read: { keyPrefix: "okkhor:ratelimit:api:read", limit: 600, windowSeconds: 60, onStoreFailure: "degrade" },
  write: { keyPrefix: "okkhor:ratelimit:api:write", limit: 120, windowSeconds: 60, onStoreFailure: "degrade" },
  search: { keyPrefix: "okkhor:ratelimit:api:search", limit: 120, windowSeconds: 60, onStoreFailure: "degrade" },
  upload: { keyPrefix: "okkhor:ratelimit:api:upload", limit: 30, windowSeconds: 60, onStoreFailure: "degrade" },
  report: { keyPrefix: "okkhor:ratelimit:api:report", limit: 20, windowSeconds: 3600, onStoreFailure: "degrade" },
  // Measurement ingestion (`M12`): a playthrough emits roughly a dozen beacons, so the budget is
  // generous enough for a rebuffer burst while still bounding a spammer. Keyed per member when
  // signed in, per client IP otherwise.
  analytics: { keyPrefix: "okkhor:ratelimit:api:analytics", limit: 240, windowSeconds: 60, onStoreFailure: "degrade" },
  // The public institutional-briefing lead form: unauthenticated, so it is keyed per client IP and
  // kept tight — a handful of briefings an hour is plenty for a human.
  inquiry: { keyPrefix: "okkhor:ratelimit:api:inquiry", limit: 10, windowSeconds: 3600, onStoreFailure: "degrade" },
  feedback: { keyPrefix: "okkhor:ratelimit:api:feedback", limit: 5, windowSeconds: 900, onStoreFailure: "degrade" },
  paymentCheckout: { keyPrefix: "okkhor:ratelimit:api:payment-checkout", limit: 10, windowSeconds: 900, onStoreFailure: "degrade" },
  payoutRequest: { keyPrefix: "okkhor:ratelimit:api:payout-request", limit: 10, windowSeconds: 900, onStoreFailure: "degrade" },
  mediaStreamToken: { keyPrefix: "okkhor:ratelimit:api:media-stream-token", limit: 60, windowSeconds: 300, onStoreFailure: "degrade" },
  playerWrite: { keyPrefix: "okkhor:ratelimit:api:player-write", limit: 60, windowSeconds: 60, onStoreFailure: "degrade" },
  scholarApply: { keyPrefix: "okkhor:ratelimit:api:scholar-apply", limit: 5, windowSeconds: 3600, onStoreFailure: "degrade" },
} as const;

export type ApiRateLimitScope = keyof typeof API_RATE_LIMITS;

/**
 * The throttle failure, shaped to satisfy `DomainErrorLike` (`code`/`message`/`status`) so a route maps
 * it through `apiErrorResponse` exactly like every module error.
 */
export class RateLimitError extends Error {
  readonly code = "RATE_LIMITED";
  readonly status = 429;

  constructor(message = "Too many requests. Please try again later.") {
    super(message);
    this.name = "RateLimitError";
  }
}

/** Identifiers are hashed before they reach a key, so a raw user id never appears in the keyspace (ADR-005). */
function buildKey(keyPrefix: string, identifier: string) {
  const digest = createHash("sha256").update(identifier).digest("hex");

  return `${keyPrefix}:${digest}`;
}

/**
 * Counts one request for the scope against the identifier's budget and throws a 429 when it is spent.
 * A store outage is swallowed (`degrade`), so Redis loss never turns into an API outage.
 */
export async function enforceApiRateLimit(scope: ApiRateLimitScope, identifier: string) {
  const rule = API_RATE_LIMITS[scope];

  let count: number;

  try {
    count = await getEphemeralStore().increment(buildKey(rule.keyPrefix, identifier), rule.windowSeconds);
  } catch (error) {
    if ((rule.onStoreFailure as "degrade" | "fail-closed") === "fail-closed") {
      console.error(`[api] Rate-limit store unavailable for the ${scope} scope.`, error);

      throw new RateLimitError();
    }

    return;
  }

  if (count > rule.limit) {
    throw new RateLimitError();
  }
}

/**
 * Convenience wrapper for route handlers that prefer an early `429` NextResponse (with `Retry-After`)
 * instead of catching `RateLimitError`.
 */
export async function enforceApiRateLimitResponse(
  scope: ApiRateLimitScope,
  identifier: string,
): Promise<NextResponse | null> {
  try {
    await enforceApiRateLimit(scope, identifier);
    return null;
  } catch (error) {
    if (error instanceof RateLimitError) {
      return NextResponse.json(
        { error: { code: error.code, message: error.message } },
        {
          status: 429,
          headers: {
            "retry-after": String(API_RATE_LIMITS[scope].windowSeconds),
            "cache-control": "no-store",
          },
        },
      );
    }
    throw error;
  }
}
