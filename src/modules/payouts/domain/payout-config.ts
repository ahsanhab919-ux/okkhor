import type { PayoutStatus } from "@/src/modules/payouts/domain/payout-types";

export type PayoutStorageDriver = "auto" | "memory" | "postgres";

/** The status a newly opened request starts in; an administrator advances it from there. */
export const DEFAULT_PAYOUT_STATUS = "requested" as const;

/** The payout/storage layer selection (`auto | memory | postgres`), read once in `infrastructure`. */
export function resolvePayoutRepositoryDriver(): PayoutStorageDriver {
  const driver = process.env.PAYOUTS_STORAGE_DRIVER;

  if (driver === "memory" || driver === "postgres") {
    return driver;
  }

  return "auto";
}
