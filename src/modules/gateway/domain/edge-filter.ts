// src/modules/gateway/domain/edge-filter.ts
import type { EdgeContext, EdgeOutcome } from "./edge-context";

export type EdgePhase = "pre" | "post";

/**
 * One edge filter. Mirrors Zuul's FilterType + order + ShouldFilter: `phase` is pre/post, `order`
 * fixes execution position, and `match` decides whether the filter applies to this request. A pre
 * filter may return a `respond` outcome to short-circuit; post filters must not.
 */
export interface EdgeFilter {
  readonly name: string;
  readonly phase: EdgePhase;
  readonly order: number;
  match(ctx: EdgeContext): boolean;
  run(ctx: EdgeContext): Promise<EdgeOutcome | void> | EdgeOutcome | void;
}
