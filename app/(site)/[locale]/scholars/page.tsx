import type { Metadata } from "next";

import { listPublishedItems } from "@/src/modules/content/application/content-service";
import { t } from "@/src/modules/experience/i18n";
import {
  ScholarsDirectoryScreen,
  type ScholarDirectoryCard,
} from "@/src/modules/experience/ui/consumer/scholars-directory-screen";
import { listVerifiedScholars } from "@/src/modules/identity/application/auth-service";
import { buildPageMetadata } from "@/src/shared/site-metadata";

import { getLocaleFromParams } from "../../../i18n";
import { ConsumerShellServer } from "../../../consumer-shell-server";

// Lane A, static/ISR (cacheable-public-surface.md §6, ADR-012 2a): the page reads no per-request
// input, so it is prerendered and revalidated rather than rendered per request.
export const revalidate = 60;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const locale = await getLocaleFromParams(params);

  return buildPageMetadata({
    locale,
    path: "/scholars",
    title: t(locale, "marketing.scholars.metaTitle"),
    description: t(locale, "marketing.scholars.metaDescription"),
  });
}

function initialsOf(name: string): string {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? "")
      .join("") || "?"
  );
}

export default async function ScholarsDirectoryPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const locale = await getLocaleFromParams(params);
  const [scholars, publishedPage] = await Promise.all([
    listVerifiedScholars(),
    listPublishedItems({ limit: 50 }),
  ]);
  const published = publishedPage.items;

  const countsByAuthor = new Map<string, number>();
  const tagsByAuthor = new Map<string, Set<string>>();

  for (const item of published) {
    if (!item.authorId) {
      continue;
    }

    countsByAuthor.set(item.authorId, (countsByAuthor.get(item.authorId) ?? 0) + 1);
    const set = tagsByAuthor.get(item.authorId) ?? new Set<string>();
    for (const tag of item.tags) {
      set.add(tag);
    }
    tagsByAuthor.set(item.authorId, set);
  }

  const cards: ScholarDirectoryCard[] = scholars
    .map((scholar) => ({
      id: scholar.id,
      displayName: scholar.displayName,
      initials: initialsOf(scholar.displayName),
      roles: [...scholar.roles],
      joinedAt: scholar.createdAt,
      publishedCount: countsByAuthor.get(scholar.id) ?? 0,
      topics: Array.from(tagsByAuthor.get(scholar.id) ?? []),
    }))
    .sort((a, b) => b.publishedCount - a.publishedCount || a.displayName.localeCompare(b.displayName));

  return (
    <ConsumerShellServer locale={locale}>
      <ScholarsDirectoryScreen
        scholars={cards}
        searchPlaceholder={t(locale, "scholars.directory.searchPlaceholder")}
      />
    </ConsumerShellServer>
  );
}
