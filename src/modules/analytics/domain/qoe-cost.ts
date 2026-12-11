import { resolveQoeRates, type QoeRates } from "@/src/modules/analytics/domain/qoe-config";
import type { QoeLane } from "@/src/modules/analytics/domain/qoe-types";

const BYTES_PER_GIGABYTE = 1_000_000_000;

/** The delivered volume a lane's cost is computed over (§6.7). */
export type QoeTotals = {
  deliveredBytes: number;
  deliveredSeconds: number;
};

/**
 * The delivered cost of one lane for a period (TQ design §6.7, D8): the R2 lane is priced per
 * gigabyte delivered, the Stream lane per delivered minute. Bytes are retained on both lanes but
 * price only the R2 lane (the Stream lane's bytes are for cross-lane volume comparison).
 */
export function laneCost(lane: QoeLane, totals: QoeTotals, rates: QoeRates = resolveQoeRates()): number {
  if (lane === "stream") {
    return (totals.deliveredSeconds / 60) * rates.streamUsdPerMinute;
  }

  return (totals.deliveredBytes / BYTES_PER_GIGABYTE) * rates.r2EgressUsdPerGb;
}

/**
 * `$/delivered-hour` for a lane (TQ design §6.7): the lane's cost divided by its delivered hours.
 * `0` when nothing was delivered, so an empty window reads as free rather than `NaN`/`Infinity`.
 */
export function deliveredHourCost(
  lane: QoeLane,
  totals: QoeTotals,
  rates: QoeRates = resolveQoeRates(),
): number {
  if (totals.deliveredSeconds <= 0) {
    return 0;
  }

  return laneCost(lane, totals, rates) / (totals.deliveredSeconds / 3600);
}
