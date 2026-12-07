// src/modules/gateway/filters/security-headers-filter.ts
import {
  buildContentSecurityPolicy,
  contentSecurityPolicyHeaderName,
  resolveCspMode,
} from "@/src/modules/platform/domain/content-security-policy";
import type { EdgeFilter } from "../domain/edge-filter";

/** Attaches the CSP built from the request nonce (middleware.ts L186–191). Post-phase. */
export const securityHeadersFilter: EdgeFilter = {
  name: "securityHeaders",
  phase: "post",
  order: 100,
  match: (ctx) => resolveCspMode() !== "off" && typeof ctx.meta.nonce === "string",
  run(ctx) {
    const mode = resolveCspMode();
    ctx.responseHeaders[contentSecurityPolicyHeaderName(mode)] = buildContentSecurityPolicy(
      ctx.meta.nonce as string,
    );
  },
};
