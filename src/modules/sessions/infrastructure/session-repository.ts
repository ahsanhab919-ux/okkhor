import type { SessionRepository } from "@/src/modules/sessions/domain/session-types";
import { getPostgresSessionRepository } from "@/src/modules/sessions/infrastructure/postgres-session-repository";
import { getMemorySessionRepository } from "@/src/modules/sessions/infrastructure/session-store";

type SessionsStorageDriver = "auto" | "memory" | "postgres";

function getSessionsStorageDriver(): SessionsStorageDriver {
  const driver = process.env.SESSIONS_STORAGE_DRIVER;

  if (driver === "memory" || driver === "postgres") {
    return driver;
  }

  return "auto";
}

export function getSessionRepository(): SessionRepository {
  const driver = getSessionsStorageDriver();

  if (driver === "memory") {
    return getMemorySessionRepository();
  }

  if (driver === "postgres") {
    return getPostgresSessionRepository();
  }

  if (process.env.NODE_ENV === "test" || process.env.NEXT_PHASE === "phase-production-build") {
    return getMemorySessionRepository();
  }

  if (process.env.DATABASE_URL) {
    return getPostgresSessionRepository();
  }

  throw new Error(
    "Sessions storage misconfiguration: DATABASE_URL is required outside test environments. Set DATABASE_URL, or set SESSIONS_STORAGE_DRIVER=memory for local, non-durable work.",
  );
}
