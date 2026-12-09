import type { CurriculumLevel } from "@/src/modules/curriculum/domain/curriculum-types";
import type { Locale } from "@/src/modules/platform/domain/locale";

/**
 * The human label for each class level (`learning-path-slice.md` §5), per locale. It lives in the
 * domain, not in the console island, so the administrator's console and the learner's read surface
 * render the same wording from one source instead of two copies drifting apart.
 */
export const CURRICULUM_LEVEL_LABELS: Record<Locale, Record<CurriculumLevel, string>> = {
  en: {
    "class-6": "Class 6",
    "class-7": "Class 7",
    "class-8": "Class 8",
    "class-9": "Class 9",
    "class-10": "Class 10",
    ssc: "SSC",
    hsc: "HSC",
  },
  bn: {
    "class-6": "ষষ্ঠ শ্রেণি",
    "class-7": "সপ্তম শ্রেণি",
    "class-8": "অষ্টম শ্রেণি",
    "class-9": "নবম শ্রেণি",
    "class-10": "দশম শ্রেণি",
    ssc: "এসএসসি",
    hsc: "এইচএসসি",
  },
};

/** The display label for a class level in the requested locale. */
export function levelLabel(level: CurriculumLevel, locale: Locale): string {
  return CURRICULUM_LEVEL_LABELS[locale][level];
}
