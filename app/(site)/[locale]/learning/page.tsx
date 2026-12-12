import type { Metadata } from "next";

import { t } from "@/src/modules/experience/i18n";
import { buildPageMetadata } from "@/src/shared/site-metadata";

import { getLocaleFromParams } from "../../../i18n";

import { LearningPathContent } from "./learning-path-content";

// Lane C, static/ISR (cacheable-public-surface.md §6, ADR-012 2b).
export const revalidate = 60;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const locale = await getLocaleFromParams(params);

  return buildPageMetadata({
    locale,
    path: "/learning",
    title: t(locale, "marketing.learning.metaTitle"),
    description: t(locale, "marketing.learning.metaDescription"),
  });
}

/**
 * The Learning Path index. It renders every published level — the class-level filter is now path
 * navigation (`/learning/<level>`), so this route reads no `searchParams` and prerenders as one
 * artifact (`cacheable-public-surface.md` §7.1, ADR-012 2b).
 */
export default async function LearningPathPage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = await getLocaleFromParams(params);

  return <LearningPathContent locale={locale} />;
}
