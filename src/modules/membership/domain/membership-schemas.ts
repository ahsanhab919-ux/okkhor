import { z } from "zod";

import { LOCALES } from "@/src/modules/platform/domain/locale";

/**
 * The payment methods a member may pick at checkout. Both ids are always valid inputs; the route
 * falls back to the deployment's `MEMBERSHIP_PAYMENT_PROVIDER` when a request omits one, so older
 * clients that only send `{ planCode }` keep working.
 */
export const SELECTABLE_PAYMENT_PROVIDERS = ["bkash", "stripe"] as const;

export type SelectablePaymentProvider = (typeof SELECTABLE_PAYMENT_PROVIDERS)[number];

export const checkoutSchema = z.object({
  planCode: z.string().trim().min(1, "A membership plan is required.").max(40),
  next: z.string().trim().max(500).optional(),
  provider: z.enum(SELECTABLE_PAYMENT_PROVIDERS).optional(),
  /**
   * The buyer's active locale. The route threads it into the gateway's success/fail/cancel legs and
   * into the browser-callback redirect, so a member who paid in Bangla is returned to the same
   * language instead of the `en` the edge would otherwise default an un-prefixed path to. Optional:
   * a client that omits it keeps the deployment default locale.
   */
  locale: z.enum(LOCALES).optional(),
});

export type CheckoutInput = z.infer<typeof checkoutSchema>;

export const providerEventSchema = z.object({
  providerReference: z.string().trim().min(1),
  status: z.enum(["confirmed", "failed", "cancelled"]),
  amountMinor: z.number().int().positive(),
  currency: z.string().trim().regex(/^[A-Z]{3}$/, "Currency must be an ISO 4217 code."),
});

export type ProviderEvent = z.infer<typeof providerEventSchema>;
