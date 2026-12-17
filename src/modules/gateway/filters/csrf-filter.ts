// src/modules/gateway/filters/csrf-filter.ts
import type { EdgeResponse } from "../domain/edge-context";
import type { EdgeFilter } from "../domain/edge-filter";

const SAFE_HTTP_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);
const CSRF_EXEMPT_PREFIXES = ["/api/payments/webhooks/", "/api/notifications/webhooks/"];
const CSRF_EXEMPT_EXACT = new Set(["/api/csp-report"]);

// Moved verbatim from middleware.ts (L55–136). `validateCsrf` returns EdgeResponse | null; a non-null
// result is the respond outcome. The host check reads ctx.headers "x-forwarded-host" / "host" / ctx.host.

/** Enforces CSRF on state-changing /api requests (middleware.ts L98–136). */
export const csrfFilter: EdgeFilter = {
  name: "csrf",
  phase: "pre",
  order: 20,
  match: (ctx) =>
    ctx.pathname.startsWith("/api/") &&
    !SAFE_HTTP_METHODS.has(ctx.method.toUpperCase()) &&
    !isCsrfExempt(ctx.pathname),
  run(ctx) {
    const forbidden = validateCsrf(ctx);
    return forbidden ? { kind: "respond", response: forbidden } : undefined;
  },
};

function isCsrfExempt(pathname: string): boolean {
  return (
    CSRF_EXEMPT_EXACT.has(pathname) ||
    CSRF_EXEMPT_PREFIXES.some((prefix) => pathname.startsWith(prefix))
  );
}

function resolveExpectedHost(ctx: { headers: ReadonlyMap<string, string>; host: string }): string {
  const forwarded = ctx.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const host = ctx.headers.get("host")?.trim();

  return (forwarded || host || ctx.host).toLowerCase();
}

/** Returns a 403 EdgeResponse when the request is rejected, or null when it is allowed. */
function validateCsrf(ctx: {
  headers: ReadonlyMap<string, string>;
  host: string;
  requestId: string;
}): EdgeResponse | null {
  const secFetchSite = ctx.headers.get("sec-fetch-site")?.toLowerCase();
  const requestId = ctx.requestId;
  const forbid = (message: string): EdgeResponse => ({
    status: 403,
    body: { error: { code: "CSRF_FORBIDDEN", message, requestId } },
  });

  if (secFetchSite === "cross-site") {
    return forbid("Cross-site state-changing requests are not allowed.");
  }

  const originOrReferer = ctx.headers.get("origin")?.trim() || ctx.headers.get("referer")?.trim();

  if (originOrReferer) {
    try {
      if (new URL(originOrReferer).host.toLowerCase() !== resolveExpectedHost(ctx)) {
        return forbid("Origin mismatch on state-changing request.");
      }
    } catch {
      return forbid("Invalid origin header on state-changing request.");
    }
  } else if (process.env.NODE_ENV === "production" && (!secFetchSite || secFetchSite === "none")) {
    // L2 (SP4 §6.3, D-3): production denies a state-changing request with no browser provenance at
    // all. The provenance-less, allow-listed endpoints never reach here (the match above excludes them).
    return forbid("Missing request provenance on state-changing request.");
  }

  return null;
}
