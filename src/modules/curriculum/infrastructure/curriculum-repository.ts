import { resolveCurriculumRepositoryDriver } from "@/src/modules/curriculum/domain/curriculum-config";
import type { CurriculumRepository } from "@/src/modules/curriculum/domain/curriculum-types";
import { getMemoryCurriculumRepository } from "@/src/modules/curriculum/infrastructure/curriculum-store";
import { getPostgresCurriculumRepository } from "@/src/modules/curriculum/infrastructure/postgres-curriculum-repository";

export function getCurriculumRepository(): CurriculumRepository {
  const driver = resolveCurriculumRepositoryDriver();

  if (driver === "memory") {
    return getMemoryCurriculumRepository();
  }

  if (driver === "postgres") {
    return getPostgresCurriculumRepository();
  }

  if (process.env.NODE_ENV === "test" || process.env.NEXT_PHASE === "phase-production-build") {
    return getMemoryCurriculumRepository();
  }

  if (process.env.DATABASE_URL) {
    return getPostgresCurriculumRepository();
  }

  throw new Error(
    "Curriculum storage misconfiguration: DATABASE_URL is required outside test environments. Set DATABASE_URL, or set CURRICULUM_STORAGE_DRIVER=memory for local, non-durable work.",
  );
}
