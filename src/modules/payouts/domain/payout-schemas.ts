import { z } from "zod";

import { PAYOUT_METHODS } from "@/src/modules/payouts/domain/payout-types";

/**
 * The withdrawal-request payload. `method` is a closed set; `accountReference` is the destination
 * account label (required and non-empty); `amount` is a positive whole number of taka (every payout
 * is an outflow).
 */
export const requestPayoutSchema = z.object({
  amount: z
    .number()
    .int("The amount must be a whole number of taka.")
    .positive("The amount must be greater than zero.")
    .max(100000000, "The amount is implausibly large."),
  method: z.enum(PAYOUT_METHODS, { message: "A method must be one of the supported payout channels." }),
  accountReference: z
    .string()
    .trim()
    .min(1, "An account reference is required.")
    .max(160, "The account reference is too long."),
});

export type RequestPayoutPayload = z.infer<typeof requestPayoutSchema>;

/**
 * The decision payload: the request to advance, the status to set, and an optional note. A decision
 * can only move a request out of `requested`, so `requested` is not an accepted value here.
 */
export const decidePayoutSchema = z.object({
  id: z.string().trim().min(1, "A payout request id is required."),
  status: z.enum(["approved", "paid", "rejected"], {
    message: "A status must be approved, paid, or rejected.",
  }),
  note: z.string().trim().max(280, "The note is too long.").optional(),
});

export type DecidePayoutPayload = z.infer<typeof decidePayoutSchema>;
