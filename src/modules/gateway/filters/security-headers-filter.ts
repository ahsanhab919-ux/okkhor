// src/modules/gateway/filters/security-headers-filter.ts
import {
  buildContentSecurityPolicy,
  contentSecurityPolicyHeaderName,
  resolveCspMode,
} from "@/src/modules/platform/domain/content-security-policy";
import type { EdgeFilter } from "../domain/edge-filter";

/**
 * Attaches the CSP built from the request nonce (middleware.ts L186–191). Post-phase.
 *
 * Also forwards the CSP header on `ctx.forwardedRequestHeaders`: Next.js 15's App Router extracts
 * the script nonce from `headers['content-security-policy']` /
 * `headers['content-security-policy-report-only']` (not `x-nonce`) when stamping `nonce="..."`
 * onto `/_next/static/chunks/*.js` and inline RSC `<script>` tags during dynamic SSR.
 */
export const securityHeadersFilter: EdgeFilter = {
  name: "securityHeaders",
  phase: "post",
  order: 100,
  match: (ctx) => resolveCspMode() !== "off" && typeof ctx.meta.nonce === "string",
  run(ctx) {
    const mode = resolveCspMode();
    const headerName = contentSecurityPolicyHeaderName(mode);
    const policy = buildContentSecurityPolicy(ctx.meta.nonce as string);

    ctx.forwardedRequestHeaders[headerName.toLowerCase()] = policy;
    ctx.responseHeaders[headerName] = policy;
  },
};
