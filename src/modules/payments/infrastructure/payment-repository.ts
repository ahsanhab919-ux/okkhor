import { resolvePaymentRepositoryDriver } from "@/src/modules/payments/domain/payment-config";
import type { RevenueRepository } from "@/src/modules/payments/domain/payment-types";
import { getMemoryRevenueRepository } from "@/src/modules/payments/infrastructure/payment-store";
import { getPostgresRevenueRepository } from "@/src/modules/payments/infrastructure/postgres-payment-repository";

export function getRevenueRepository(): RevenueRepository {
  const driver = resolvePaymentRepositoryDriver();

  if (driver === "memory") {
    return getMemoryRevenueRepository();
  }

  if (driver === "postgres") {
    return getPostgresRevenueRepository();
  }

  if (process.env.NODE_ENV === "test" || process.env.NEXT_PHASE === "phase-production-build") {
    return getMemoryRevenueRepository();
  }

  if (process.env.DATABASE_URL) {
    return getPostgresRevenueRepository();
  }

  throw new Error(
    "Revenue storage misconfiguration: DATABASE_URL is required outside test environments. Set DATABASE_URL, or set PAYMENTS_STORAGE_DRIVER=memory for local, non-durable work.",
  );
}
