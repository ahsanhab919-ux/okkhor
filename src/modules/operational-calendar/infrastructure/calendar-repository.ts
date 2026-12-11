import { resolveOperationalCalendarStorageDriver } from "@/src/modules/operational-calendar/domain/calendar-config";
import type { CalendarRepository } from "@/src/modules/operational-calendar/domain/calendar-types";
import { getMemoryCalendarRepository } from "@/src/modules/operational-calendar/infrastructure/calendar-store";
import { getPostgresCalendarRepository } from "@/src/modules/operational-calendar/infrastructure/postgres-calendar-repository";

export function getCalendarRepository(): CalendarRepository {
  const driver = resolveOperationalCalendarStorageDriver();

  if (driver === "memory") {
    return getMemoryCalendarRepository();
  }

  if (driver === "postgres") {
    return getPostgresCalendarRepository();
  }

  if (process.env.NODE_ENV === "test" || process.env.NEXT_PHASE === "phase-production-build") {
    return getMemoryCalendarRepository();
  }

  if (process.env.DATABASE_URL) {
    return getPostgresCalendarRepository();
  }

  throw new Error(
    "Operational calendar storage misconfiguration: DATABASE_URL is required outside test environments. Set DATABASE_URL, or set OPERATIONAL_CALENDAR_STORAGE_DRIVER=memory for local, non-durable work.",
  );
}
