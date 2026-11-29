import type { CurriculumStatus } from "@/src/modules/curriculum/domain/curriculum-types";

export type CurriculumStorageDriver = "auto" | "memory" | "postgres";

/** The status a newly curated unit starts in; an administrator publishes it afterwards. */
export const DEFAULT_CURRICULUM_STATUS: CurriculumStatus = "draft";

/** The curriculum/storage layer selection (`auto | memory | postgres`), read once in `infrastructure`. */
export function resolveCurriculumRepositoryDriver(): CurriculumStorageDriver {
  const driver = process.env.CURRICULUM_STORAGE_DRIVER;

  if (driver === "memory" || driver === "postgres") {
    return driver;
  }

  return "auto";
}
