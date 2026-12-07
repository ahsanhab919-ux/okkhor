// src/modules/gateway/filters/access-log-filter.ts
import type { EdgeFilter } from "../domain/edge-filter";

/** Emits one structured access line per /api request (new in the refactor — observability). */
export const accessLogFilter: EdgeFilter = {
  name: "accessLog",
  phase: "post",
  order: 200,
  match: (ctx) => ctx.pathname.startsWith("/api/"),
  run(ctx) {
    const startedAt = typeof ctx.meta.startedAt === "number" ? ctx.meta.startedAt : Date.now();
    const durationMs = Date.now() - startedAt;

    console.log(
      `[edge] ${ctx.method} ${ctx.pathname}${ctx.search} requestId=${ctx.requestId} durationMs=${durationMs}`,
    );
  },
};
