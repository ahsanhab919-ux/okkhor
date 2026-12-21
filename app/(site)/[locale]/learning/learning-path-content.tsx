import { listPublishedCurriculumUnits } from "@/src/modules/curriculum/application/curriculum-service";
import { levelLabel } from "@/src/modules/curriculum/domain/curriculum-labels";
import {
  CURRICULUM_LEVELS,
  type CurriculumLevel,
} from "@/src/modules/curriculum/domain/curriculum-types";
import {
  LearningPathScreen,
  type LearningGroup,
  type LearningLevelFilter,
  type LearningPathLabels,
} from "@/src/modules/experience/ui/consumer/learning/learning-path-screen";
import { t, type Locale } from "@/src/modules/experience/i18n";

import { ConsumerShellServer } from "../../../consumer-shell-server";

/** Resolves the `Learning Path` copy (hero, filter, empty state) for the active locale. */
function buildLabels(locale: Locale): LearningPathLabels {
  return {
    eyebrow: t(locale, "marketing.learning.eyebrow"),
    title: t(locale, "marketing.learning.title"),
    lead: t(locale, "marketing.learning.lead"),
    publishedUnits: t(locale, "marketing.learning.publishedUnits"),
    filterAria: t(locale, "marketing.learning.filterAria"),
    allLevels: t(locale, "marketing.learning.allLevels"),
    empty: t(locale, "marketing.learning.empty"),
  };
}

/**
 * The published-syllabus read, shared by `/learning` (every level) and `/learning/[level]` (one
 * level). The page bodies live only here, so the two routes cannot fork (ADR-012 2b).
 *
 * The `okhor-new` Learning Path (`ADR-010` rollout step 6). It is the published-syllabus read the
 * curriculum slice deferred (`curriculum-slice.md` §4): every unit the archive team has published,
 * grouped Class 6 → HSC, with a class-level filter. It reads the `curriculum` module directly at the
 * composition root (no HTTP round-trip) and is public, because a published unit is public content
 * (`learning-path-slice.md` §1, §7). The Stitch progress rings and per-learner completion have no
 * backing record and are therefore omitted rather than faked (`ADR-001`).
 */
export async function LearningPathContent({
  locale,
  activeLevel,
}: {
  locale: Locale;
  activeLevel?: CurriculumLevel;
}) {
  const units = await listPublishedCurriculumUnits();
  const visible = activeLevel ? units.filter((unit) => unit.level === activeLevel) : units;

  const groups: LearningGroup[] = CURRICULUM_LEVELS.filter((group) =>
    visible.some((unit) => unit.level === group),
  ).map((group) => ({
    level: group,
    label: levelLabel(group, locale),
    units: visible
      .filter((unit) => unit.level === group)
      .map((unit) => ({
        id: unit.id,
        title: unit.title,
        subject: unit.subject,
        summary: unit.summary,
      })),
  }));

  const levels: LearningLevelFilter[] = CURRICULUM_LEVELS.map((option) => ({
    value: option,
    label: levelLabel(option, locale),
  }));

  return (
    <ConsumerShellServer locale={locale}>
      <LearningPathScreen
        activeLevel={activeLevel}
        groups={groups}
        labels={buildLabels(locale)}
        levels={levels}
        unitCount={units.length}
      />
    </ConsumerShellServer>
  );
}
