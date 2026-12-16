export type AuditStorageDriver = "auto" | "memory" | "postgres";

/**
 * The audit/storage layer selection (`auto | memory | postgres`), read once in `infrastructure`.
 * Mirrors the other modules' driver resolution so the ledger follows the same deployment switches.
 */
export function resolveAuditRepositoryDriver(): AuditStorageDriver {
  const driver = process.env.CONTENT_AUDIT_STORAGE_DRIVER;

  if (driver === "memory" || driver === "postgres") {
    return driver;
  }

  return "auto";
}
