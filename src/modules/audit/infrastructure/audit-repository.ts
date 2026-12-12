import { resolveAuditRepositoryDriver } from "@/src/modules/audit/domain/audit-config";
import type { ContentAuditRepository } from "@/src/modules/audit/domain/audit-types";
import { getMemoryContentAuditRepository } from "@/src/modules/audit/infrastructure/audit-store";
import { getPostgresContentAuditRepository } from "@/src/modules/audit/infrastructure/postgres-audit-repository";

/**
 * Composition root for the content-audit ledger. Explicit `memory`/`postgres` wins; `auto` picks the
 * in-memory repository under tests and the production build, and Postgres whenever `DATABASE_URL` is
 * configured. Mirrors `getPayoutRepository`.
 */
export function getContentAuditRepository(): ContentAuditRepository {
  const driver = resolveAuditRepositoryDriver();

  if (driver === "memory") {
    return getMemoryContentAuditRepository();
  }

  if (driver === "postgres") {
    return getPostgresContentAuditRepository();
  }

  if (process.env.NODE_ENV === "test" || process.env.NEXT_PHASE === "phase-production-build") {
    return getMemoryContentAuditRepository();
  }

  if (process.env.DATABASE_URL) {
    return getPostgresContentAuditRepository();
  }

  throw new Error(
    "Content-audit storage misconfiguration: DATABASE_URL is required outside test environments. Set DATABASE_URL, or set CONTENT_AUDIT_STORAGE_DRIVER=memory for local, non-durable work.",
  );
}
