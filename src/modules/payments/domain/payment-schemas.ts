import { z } from "zod";

import { REVENUE_SOURCES, REVENUE_STATUSES } from "@/src/modules/payments/domain/payment-types";

/**
 * The record-entry payload. `label` is required and non-empty; `source` is a closed set; `amount` is
 * a positive whole number of taka (every entry is an inflow) (`payments-slice.md` §6).
 */
export const recordRevenueEntrySchema = z.object({
  label: z.string().trim().min(1, "A label is required.").max(160, "The label is too long."),
  source: z.enum(REVENUE_SOURCES, { message: "A source must be one of the supported revenue streams." }),
  amount: z
    .number()
    .int("The amount must be a whole number of taka.")
    .positive("The amount must be greater than zero.")
    .max(100000000, "The amount is implausibly large."),
  /** Optionally attributes the entry to a scholar's channel for their creator-scoped earnings. */
  attributedScholarId: z.string().trim().min(1, "A scholar id must be non-empty.").max(160, "The scholar id is too long.").optional(),
});

export type RecordRevenueEntryPayload = z.infer<typeof recordRevenueEntrySchema>;

/**
 * The settlement payload: the entry to advance and the status to set (`payments-slice.md` §6).
 */
export const settleRevenueEntrySchema = z.object({
  id: z.string().trim().min(1, "A revenue entry id is required."),
  status: z.enum(REVENUE_STATUSES, { message: "A status must be pending or settled." }),
});

export type SettleRevenueEntryPayload = z.infer<typeof settleRevenueEntrySchema>;
