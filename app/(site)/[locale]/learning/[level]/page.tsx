import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { CURRICULUM_LEVELS } from "@/src/modules/curriculum/domain/curriculum-types";
import { buildPageMetadata } from "@/src/shared/site-metadata";

import { getLocaleFromParams } from "../../../../i18n";

import { LearningPathContent } from "../learning-path-content";

// Lane C, static/ISR (cacheable-public-surface.md §6, ADR-012 2b).
export const revalidate = 60;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ level: string; locale: string }>;
}): Promise<Metadata> {
  const { level } = await params;
  const locale = await getLocaleFromParams(params);

  return buildPageMetadata({
    locale,
    path: `/learning/${level}`,
    title: "Learning Path · Okkhor",
    description: "Follow the published class-level syllabus, from Class 6 through HSC.",
  });
}

/** One prerendered page per curriculum level — the class-level filter as a path segment. */
export function generateStaticParams() {
  return CURRICULUM_LEVELS.map((level) => ({ level }));
}

/**
 * The Learning Path for one class level (ADR-012 2b: the facet moved from `?level=` into the path so
 * the page prerenders). An unknown level is a genuine 404 — the level set is closed and build-known,
 * so `generateStaticParams` enumerates it exactly and nothing else is reachable.
 */
export default async function LearningLevelPage({
  params,
}: {
  params: Promise<{ level: string; locale: string }>;
}) {
  const { level } = await params;
  const activeLevel = CURRICULUM_LEVELS.find((candidate) => candidate === level);
  if (!activeLevel) notFound();

  const locale = await getLocaleFromParams(params);

  return <LearningPathContent activeLevel={activeLevel} locale={locale} />;
}
