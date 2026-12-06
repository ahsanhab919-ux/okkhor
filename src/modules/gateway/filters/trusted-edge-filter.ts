// src/modules/gateway/filters/trusted-edge-filter.ts
import type { EdgeFilter } from "../domain/edge-filter";

const HEALTH_PATHS = new Set(["/api/health", "/api/health/ready"]);

/** Rejects production traffic that did not traverse the trusted edge (middleware.ts L159–175). */
export const trustedEdgeFilter: EdgeFilter = {
  name: "trustedEdge",
  phase: "pre",
  order: 10,
  match: (ctx) =>
    process.env.NODE_ENV === "production" && !HEALTH_PATHS.has(ctx.pathname) && !ctx.clientIp,
  run: (ctx) => ({
    kind: "respond",
    response: {
      status: 403,
      body: {
        error: {
          code: "EDGE_UNTRUSTED",
          message: "Request did not arrive through the trusted edge.",
          requestId: ctx.requestId,
        },
      },
    },
  }),
};
