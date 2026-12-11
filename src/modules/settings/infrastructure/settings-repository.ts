import { resolveSettingsRepositoryDriver } from "@/src/modules/settings/domain/settings-config";
import type { SettingsRepository } from "@/src/modules/settings/domain/settings-types";
import { getPostgresSettingsRepository } from "@/src/modules/settings/infrastructure/postgres-settings-repository";
import { getMemorySettingsRepository } from "@/src/modules/settings/infrastructure/settings-store";

export function getSettingsRepository(): SettingsRepository {
  const driver = resolveSettingsRepositoryDriver();

  if (driver === "memory") {
    return getMemorySettingsRepository();
  }

  if (driver === "postgres") {
    return getPostgresSettingsRepository();
  }

  if (process.env.NODE_ENV === "test" || process.env.NEXT_PHASE === "phase-production-build") {
    return getMemorySettingsRepository();
  }

  if (process.env.DATABASE_URL) {
    return getPostgresSettingsRepository();
  }

  throw new Error(
    "Settings storage misconfiguration: DATABASE_URL is required outside test environments. Set DATABASE_URL, or set SETTINGS_STORAGE_DRIVER=memory for local, non-durable work.",
  );
}
