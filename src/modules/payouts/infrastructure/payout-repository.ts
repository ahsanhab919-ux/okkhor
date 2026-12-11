import { resolvePayoutRepositoryDriver } from "@/src/modules/payouts/domain/payout-config";
import type { PayoutRepository } from "@/src/modules/payouts/domain/payout-types";
import { getMemoryPayoutRepository } from "@/src/modules/payouts/infrastructure/payout-store";
import { getPostgresPayoutRepository } from "@/src/modules/payouts/infrastructure/postgres-payout-repository";

export function getPayoutRepository(): PayoutRepository {
  const driver = resolvePayoutRepositoryDriver();

  if (driver === "memory") {
    return getMemoryPayoutRepository();
  }

  if (driver === "postgres") {
    return getPostgresPayoutRepository();
  }

  if (process.env.NODE_ENV === "test" || process.env.NEXT_PHASE === "phase-production-build") {
    return getMemoryPayoutRepository();
  }

  if (process.env.DATABASE_URL) {
    return getPostgresPayoutRepository();
  }

  throw new Error(
    "Payout storage misconfiguration: DATABASE_URL is required outside test environments. Set DATABASE_URL, or set PAYOUTS_STORAGE_DRIVER=memory for local, non-durable work.",
  );
}
