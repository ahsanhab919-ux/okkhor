"use client";

import Link from "next/link";

/** One published curriculum unit, already reduced to the fields the card renders. */
export type LearningUnit = {
  id: string;
  title: string;
  subject: string;
  summary?: string;
};

/** The published units of one class level, labelled in the active locale by the page. */
export type LearningGroup = {
  level: string;
  label: string;
  units: LearningUnit[];
};

/** One entry of the class-level filter, labelled in the active locale by the page. */
export type LearningLevelFilter = {
  value: string;
  label: string;
};

/**
 * The `Learning Path` copy, resolved server-side so the catalog never enters the client bundle
 * (`ADR-002`).
 */
export type LearningPathLabels = {
  eyebrow: string;
  title: string;
  lead: string;
  publishedUnits: string;
  filterAria: string;
  allLevels: string;
  empty: string;
};

/**
 * The `okhor-new` Learning Path — the learner-facing published-syllabus read. Every published unit
 * is grouped Class 6 → HSC with a class-level filter; the filter is a plain navigation (each option
 * is a `?level=` link), so the screen itself holds no state. The Stitch progress rings and
 * per-learner completion have no backing record and are omitted rather than faked (`ADR-001`).
 */
export function LearningPathScreen({
  groups,
  unitCount,
  activeLevel,
  levels,
  labels,
}: {
  groups: LearningGroup[];
  unitCount: number;
  activeLevel?: string;
  levels: LearningLevelFilter[];
  labels: LearningPathLabels;
}) {
  const pillClass = (active: boolean) =>
    `px-3 py-1.5 rounded-full text-xs font-bold transition-colors ${
      active
        ? "bg-primary text-on-primary"
        : "bg-surface-container text-on-surface-variant border border-outline-variant/35 hover:border-outline"
    }`;

  return (
    <div className="space-y-6">
      <section className="p-6 sm:p-8 rounded-3xl bg-gradient-to-br from-surface-container via-surface-container to-primary/10 border border-outline-variant/25 flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="max-w-2xl">
          <span className="text-[11px] font-bold uppercase tracking-widest text-primary">
            {labels.eyebrow}
          </span>
          <h1 className="font-headline text-2xl sm:text-3xl font-extrabold tracking-tight text-on-surface mt-1">
            {labels.title}
          </h1>
          <p className="text-sm text-on-surface-variant mt-2">{labels.lead}</p>
        </div>
        <span className="px-4 py-3 rounded-2xl bg-surface-container-low border border-outline-variant/20 text-center self-start md:self-auto">
          <strong className="block font-headline text-2xl font-extrabold text-on-surface">
            {unitCount}
          </strong>
          <span className="text-[11px] font-semibold text-on-surface-variant">{labels.publishedUnits}</span>
        </span>
      </section>

      <nav aria-label={labels.filterAria} className="flex flex-wrap items-center gap-2">
        <Link className={pillClass(!activeLevel)} href="/learning">
          {labels.allLevels}
        </Link>
        {levels.map((option) => (
          <Link
            aria-current={activeLevel === option.value ? "page" : undefined}
            className={pillClass(activeLevel === option.value)}
            href={`/learning?level=${option.value}`}
            key={option.value}
          >
            {option.label}
          </Link>
        ))}
      </nav>

      {groups.length === 0 ? (
        <p className="p-8 rounded-2xl bg-surface-container border border-outline-variant/20 text-sm text-on-surface-variant text-center">
          {labels.empty}
        </p>
      ) : (
        <div className="space-y-8">
          {groups.map((group) => (
            <section aria-label={group.label} className="space-y-3" key={group.level}>
              <h2 className="font-headline text-lg font-extrabold text-on-surface">{group.label}</h2>
              <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                {group.units.map((unit) => (
                  <li
                    className="p-5 rounded-2xl bg-surface-container border border-outline-variant/20 hover:border-primary/40 transition-colors flex flex-col gap-2"
                    key={unit.id}
                  >
                    <h3 className="font-headline font-bold text-base text-on-surface">{unit.title}</h3>
                    <p className="text-[11px] font-semibold text-primary uppercase tracking-wide">
                      {group.label} · {unit.subject}
                    </p>
                    {unit.summary ? (
                      <p className="text-xs text-on-surface-variant leading-relaxed">{unit.summary}</p>
                    ) : null}
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
