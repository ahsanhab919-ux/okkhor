import { z } from "zod";

import { QOE_LANES } from "@/src/modules/analytics/domain/qoe-types";

const nonNegativeNumber = z.number().finite().min(0);
const nonNegativeInteger = z.number().int().min(0);

/**
 * The `qoe_summary` event's numeric payload (TQ design §6.2). Every counter is a non-negative finite
 * number, so a malformed beacon is rejected at the route rather than persisted as `NaN`/`Infinity`;
 * `lane` is the lane the player mounted and `completed` is a boolean.
 */
export const qoeSummaryPropertiesSchema = z.object({
  lane: z.enum(QOE_LANES, { message: "A QoE lane must be one of hls, stream." }),
  startupMs: nonNegativeNumber,
  playedSeconds: nonNegativeNumber,
  deliveredBytes: nonNegativeNumber,
  rebufferCount: nonNegativeInteger,
  rebufferSeconds: nonNegativeNumber,
  renditionHeight: nonNegativeInteger,
  renditionSwitches: nonNegativeInteger,
  failures: nonNegativeInteger,
  completed: z.boolean(),
});

export type QoeSummaryProperties = z.infer<typeof qoeSummaryPropertiesSchema>;
