import type { Metadata } from "next";
import Link from "next/link";
import React from "react";

import { getChromeContext } from "@/app/i18n";
import { listPublishedCurriculumUnits } from "@/src/modules/curriculum/application/curriculum-service";
import { levelLabel } from "@/src/modules/curriculum/domain/curriculum-labels";
import {
  CURRICULUM_LEVELS,
  type CurriculumLevel,
} from "@/src/modules/curriculum/domain/curriculum-types";
import { t } from "@/src/modules/experience/i18n";
import { PublicTopNav } from "@/src/modules/experience/ui";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Learning Path | Okkhor",
  description: "Follow the published class-level syllabus, from Class 6 through HSC.",
};

/** Narrows the `?level=` query to a supported class level, or `undefined` for "every level". */
function parseLevelFilter(value: string | undefined): CurriculumLevel | undefined {
  return CURRICULUM_LEVELS.find((level) => level === value);
}

/**
 * The learner-facing `/learning` surface — the Stitch "Learning Path - Okkhor" screen. It is the
 * published-syllabus read the curriculum slice deferred (`curriculum-slice.md` §4): every unit the
 * archive team has published, grouped Class 6 → HSC, with a class-level filter. It reads the
 * `curriculum` module directly at the composition root (no HTTP round-trip) and is public, because a
 * published unit is public content (`learning-path-slice.md` §1, §7). The Stitch progress rings and
 * per-learner completion have no backing record and are therefore omitted rather than faked
 * (`ADR-001`).
 */
export default async function LearningPathPage({
  searchParams,
}: {
  searchParams: Promise<{ level?: string }>;
}) {
  const { level } = await searchParams;
  const { locale, labels, navItems } = await getChromeContext();
  const activeLevel = parseLevelFilter(level);
  const units = await listPublishedCurriculumUnits();
  const visible = activeLevel ? units.filter((unit) => unit.level === activeLevel) : units;

  return (
    <div className="marketing-shell">
      <PublicTopNav items={navItems} labels={labels} />

      <main className="page-shell page-shell--wide">
        <section className="content-band">
          <header className="page-hero">
            <div>
              <p className="eyebrow eyebrow--blue">{t(locale, "marketing.learning.eyebrow")}</p>
              <h1 className="page-hero__title">{t(locale, "marketing.learning.title")}</h1>
              <p className="page-hero__lead">{t(locale, "marketing.learning.lead")}</p>
            </div>
            <div className="page-hero__actions">
              <span className="page-hero__count">
                <strong>{units.length}</strong>
                <span>{t(locale, "marketing.learning.publishedUnits")}</span>
              </span>
            </div>
          </header>

          <nav aria-label={t(locale, "marketing.learning.filterAria")} className="explore-filters">
            <Link className={activeLevel ? "explore-pill" : "explore-pill explore-pill--active"} href="/learning">
              {t(locale, "marketing.learning.allLevels")}
            </Link>
            {CURRICULUM_LEVELS.map((option) => (
              <Link
                className={activeLevel === option ? "explore-pill explore-pill--active" : "explore-pill"}
                href={`/learning?level=${option}`}
                key={option}
              >
                {levelLabel(option, locale)}
              </Link>
            ))}
          </nav>

          {visible.length === 0 ? (
            <p className="curriculum-empty">{t(locale, "marketing.learning.empty")}</p>
          ) : (
            CURRICULUM_LEVELS.filter((group) => visible.some((unit) => unit.level === group)).map(
              (group) => (
                <section aria-label={levelLabel(group, locale)} className="topic-section" key={group}>
                  <h2 className="topic-section__heading">{levelLabel(group, locale)}</h2>
                  <ul className="curriculum-grid">
                    {visible
                      .filter((unit) => unit.level === group)
                      .map((unit) => (
                        <li className="curriculum-card" key={unit.id}>
                          <div className="curriculum-card__head">
                            <div>
                              <h3 className="curriculum-card__title">{unit.title}</h3>
                              <p className="curriculum-card__meta">
                                {levelLabel(unit.level, locale)} · {unit.subject}
                              </p>
                            </div>
                          </div>

                          {unit.summary ? (
                            <p className="curriculum-card__summary">{unit.summary}</p>
                          ) : null}
                        </li>
                      ))}
                  </ul>
                </section>
              ),
            )
          )}
        </section>
      </main>
    </div>
  );
}
