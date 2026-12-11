import type { TaskRepository } from "../domain/task-types";

import { getPostgresTaskRepository } from "./postgres-task-repository";
import { getMemoryTaskRepository } from "./task-store";

export function getTaskRepository(): TaskRepository {
  const driver = process.env.TASKS_STORAGE_DRIVER?.trim().toLowerCase() ?? "auto";

  if (driver === "memory") {
    return getMemoryTaskRepository();
  }

  if (driver === "postgres") {
    return getPostgresTaskRepository();
  }

  if (process.env.NODE_ENV === "test" || process.env.NEXT_PHASE === "phase-production-build") {
    return getMemoryTaskRepository();
  }

  if (process.env.DATABASE_URL) {
    return getPostgresTaskRepository();
  }

  throw new Error(
    "Task storage misconfiguration: DATABASE_URL is required outside test environments unless TASKS_STORAGE_DRIVER=memory is set.",
  );
}
