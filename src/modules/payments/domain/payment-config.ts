import type { RevenueStatus } from "@/src/modules/payments/domain/payment-types";

export type PaymentStorageDriver = "auto" | "memory" | "postgres";

/** The status a newly recorded entry starts in; an administrator settles it once the funds clear. */
export const DEFAULT_REVENUE_STATUS: RevenueStatus = "pending";

/** The revenue/storage layer selection (`auto | memory | postgres`), read once in `infrastructure`. */
export function resolvePaymentRepositoryDriver(): PaymentStorageDriver {
  const driver = process.env.PAYMENTS_STORAGE_DRIVER;

  if (driver === "memory" || driver === "postgres") {
    return driver;
  }

  return "auto";
}
