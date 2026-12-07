// src/modules/gateway/application/edge-pipeline.ts
import type { EdgeContext, EdgeOutcome } from "../domain/edge-context";
import type { EdgeFilter } from "../domain/edge-filter";

/** Builds the D9 failure envelope for a filter that threw. */
function filterFailure(ctx: EdgeContext, filter: EdgeFilter): EdgeOutcome {
  return {
    kind: "respond",
    response: {
      status: 500,
      body: {
        error: {
          code: "EDGE_FILTER_FAILED",
          message: `Edge filter "${filter.name}" failed.`,
          requestId: ctx.requestId,
        },
      },
    },
  };
}

function record(ctx: EdgeContext, key: string, name: string): void {
  ctx.meta[key] = [...((ctx.meta[key] as string[]) ?? []), name];
}

/**
 * Runs the ordered edge pipeline: pre filters (ascending order, may short-circuit) then post filters
 * (ascending order, annotate only). A throwing pre filter becomes a 500 EDGE_FILTER_FAILED (D9) so one
 * bad filter cannot wedge the edge; a throwing post filter is recorded and execution continues.
 */
export async function runEdgePipeline(
  ctx: EdgeContext,
  filters: readonly EdgeFilter[],
): Promise<EdgeOutcome> {
  const byOrder = (a: EdgeFilter, b: EdgeFilter) => a.order - b.order;
  let outcome: EdgeOutcome = { kind: "continue" };

  for (const filter of filters.filter((f) => f.phase === "pre").sort(byOrder)) {
    if (!filter.match(ctx)) continue;
    record(ctx, "filtersRun", filter.name);

    let result: EdgeOutcome | void;
    try {
      result = await filter.run(ctx);
    } catch {
      return filterFailure(ctx, filter);
    }

    if (result?.kind === "respond") {
      outcome = result;
      break;
    }
  }

  for (const filter of filters.filter((f) => f.phase === "post").sort(byOrder)) {
    if (!filter.match(ctx)) continue;
    record(ctx, "filtersRun", filter.name);

    try {
      await filter.run(ctx);
    } catch {
      record(ctx, "filterErrors", filter.name);
    }
  }

  return outcome;
}
