import { countDistinctSessions, countEventsByName } from "@/src/modules/analytics/application/analytics-service";
import type { AnalyticsEventName, AnalyticsWindow } from "@/src/modules/analytics/domain/analytics-types";

/** The commerce funnel, in delivery order. Steps with no events report `0`. */
export const ACTIVATION_FUNNEL_STEPS = [
  "sample_start",
  "checkout_start",
  "checkout_success",
  "first_paid_playback",
] as const satisfies readonly AnalyticsEventName[];

export type ActivationFunnelRow = { step: AnalyticsEventName; count: number };

export type ActivationMetrics = {
  /** Every event with a non-zero tally in the window, `count` descending. */
  events: { label: AnalyticsEventName; count: number }[];
  /** The fixed commerce funnel, zero-filled. */
  funnel: ActivationFunnelRow[];
  /** Distinct viewing sessions in the window. */
  sessions: number;
};

/** Rolls the raw event log into the shapes the admin dashboard renders. */
export async function buildActivationMetrics(window: AnalyticsWindow): Promise<ActivationMetrics> {
  const [counts, sessions] = await Promise.all([
    countEventsByName(window),
    countDistinctSessions(window),
  ]);
  const byName = new Map(counts.map((entry) => [entry.name, entry.count]));

  return {
    events: counts.map((entry) => ({ label: entry.name, count: entry.count })),
    funnel: ACTIVATION_FUNNEL_STEPS.map((step) => ({ step, count: byName.get(step) ?? 0 })),
    sessions,
  };
}
