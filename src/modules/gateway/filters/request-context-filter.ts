// src/modules/gateway/filters/request-context-filter.ts
import { DEFAULT_LOCALE, LOCALE_REQUEST_HEADER } from "@/src/modules/platform/domain/locale";
import { parseLocaleFromPath } from "@/src/modules/platform/domain/locale-path";

import type { EdgeFilter } from "../domain/edge-filter";

/** Mints the nonce and correlation id, and forwards them to the origin (middleware.ts L138–153). */
export const requestContextFilter: EdgeFilter = {
  name: "requestContext",
  phase: "pre",
  order: 0,
  match: () => true,
  run(ctx) {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    const nonce = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");

    ctx.meta.nonce = nonce;
    ctx.meta.startedAt = Date.now();
    ctx.forwardedRequestHeaders["x-nonce"] = nonce;
    ctx.forwardedRequestHeaders["x-request-id"] = ctx.requestId;
    // The resolved locale, forwarded so the locale-less not-found boundary can set `lang`
    // (`frontend-audit` Q2). An unprefixed public path is the default locale, matching the
    // rewrite `localeRewrite` (order 40) applies downstream.
    ctx.forwardedRequestHeaders[LOCALE_REQUEST_HEADER] =
      parseLocaleFromPath(ctx.pathname) ?? DEFAULT_LOCALE;
  },
};
