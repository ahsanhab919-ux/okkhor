import { countDistinctSessions, countEventsByName } from "@/src/modules/analytics/application/analytics-service";
import { deliveredHourCost } from "@/src/modules/analytics/domain/qoe-cost";
import { QOE_LANES, type QoeLane, type QoeSessionRecord } from "@/src/modules/analytics/domain/qoe-types";
import type { AnalyticsEventName, AnalyticsWindow } from "@/src/modules/analytics/domain/analytics-types";
import {
  getQoeRollupRepository,
  type QoeEpisodeSummary,
} from "@/src/modules/analytics/infrastructure/qoe-rollup-repository";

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

/** One lane's QoE performance in the window (§6.8). */
export type QoeLaneMetrics = {
  lane: QoeLane;
  sessions: number;
  deliveredMinutes: number;
  deliveredBytes: number;
  /** The p50/p95 startup latency across the window's sessions, in milliseconds. */
  startupP50Ms: number;
  startupP95Ms: number;
  /** Failure events per session. */
  failuresPerSession: number;
  /** Completed sessions as a share of all sessions, 0–1. */
  completionRate: number;
  mismatches: number;
  /** A lane's estimated cost per delivered hour, from the §6.7 rate seam. */
  deliveredHourUsd: number;
};

export type QoeMetrics = {
  /** Always both lanes, in `QOE_LANES` order; a lane with no data reports zeros. */
  lanes: QoeLaneMetrics[];
  /** Per-episode drill-down rows, most-delivered first. */
  episodes: QoeEpisodeSummary[];
  /** `true` when the window contains at least one measured session. */
  hasData: boolean;
};

/** Nearest-rank percentile; `0` for an empty sample, so an empty lane reads as free, not `NaN`. */
function percentile(values: number[], fraction: number): number {
  if (values.length === 0) {
    return 0;
  }

  const sorted = [...values].sort((left, right) => left - right);
  const rank = Math.ceil(fraction * sorted.length);

  return sorted[Math.min(sorted.length - 1, Math.max(0, rank - 1))] ?? 0;
}

/** Rolls the K2-materialized QoE telemetry into the shapes the admin dashboard renders (§6.8). */
export async function buildQoeMetrics(window: AnalyticsWindow): Promise<QoeMetrics> {
  const repository = getQoeRollupRepository();
  const [summary, episodes] = await Promise.all([
    repository.qoeSummary(window),
    repository.perEpisodeQoe(window),
  ]);

  const sessionsByLane = new Map<QoeLane, QoeSessionRecord[]>();

  for (const session of summary.sessions) {
    const list = sessionsByLane.get(session.lane) ?? [];
    list.push(session);
    sessionsByLane.set(session.lane, list);
  }

  const lanes = QOE_LANES.map((lane): QoeLaneMetrics => {
    const bucket = summary.platform.find((row) => row.lane === lane);
    const startup = (sessionsByLane.get(lane) ?? []).map((session) => session.startupMs);
    const sessionCount = bucket?.sessions ?? 0;
    const totals = {
      deliveredBytes: bucket?.deliveredBytes ?? 0,
      deliveredSeconds: bucket?.deliveredSeconds ?? 0,
    };

    return {
      lane,
      sessions: sessionCount,
      deliveredMinutes: totals.deliveredSeconds / 60,
      deliveredBytes: totals.deliveredBytes,
      startupP50Ms: percentile(startup, 0.5),
      startupP95Ms: percentile(startup, 0.95),
      failuresPerSession: sessionCount > 0 ? (bucket?.failures ?? 0) / sessionCount : 0,
      completionRate: sessionCount > 0 ? (bucket?.completions ?? 0) / sessionCount : 0,
      mismatches: bucket?.mismatches ?? 0,
      deliveredHourUsd: deliveredHourCost(lane, totals),
    };
  });

  return {
    lanes,
    episodes: [...episodes].sort((left, right) => right.deliveredSeconds - left.deliveredSeconds),
    hasData: summary.platform.some((row) => row.sessions > 0),
  };
}
