import { z } from "zod";

export const checkoutSchema = z.object({
  planCode: z.string().trim().min(1, "A membership plan is required.").max(40),
  next: z.string().trim().max(500).optional(),
});

export type CheckoutInput = z.infer<typeof checkoutSchema>;

export const providerEventSchema = z.object({
  providerReference: z.string().trim().min(1),
  status: z.enum(["confirmed", "failed", "cancelled"]),
  amountMinor: z.number().int().positive(),
  currency: z.string().trim().regex(/^[A-Z]{3}$/, "Currency must be an ISO 4217 code."),
});

export type ProviderEvent = z.infer<typeof providerEventSchema>;
