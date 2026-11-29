import type { CurriculumLevel } from "@/src/modules/curriculum/domain/curriculum-types";

/**
 * The human label for each class level (`learning-path-slice.md` §5). It lives in the domain, not in
 * the console island, so the administrator's console and the learner's read surface render the same
 * wording from one source instead of two copies drifting apart.
 */
export const CURRICULUM_LEVEL_LABELS: Record<CurriculumLevel, string> = {
  "class-6": "Class 6",
  "class-7": "Class 7",
  "class-8": "Class 8",
  "class-9": "Class 9",
  "class-10": "Class 10",
  ssc: "SSC",
  hsc: "HSC",
};

/** The display label for a class level. */
export function levelLabel(level: CurriculumLevel): string {
  return CURRICULUM_LEVEL_LABELS[level];
}
