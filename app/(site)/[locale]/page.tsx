import type { Metadata } from "next";

import {
  countPublishedItems,
  listPublishedItems,
} from "@/src/modules/content/application/content-service";
import { t } from "@/src/modules/experience/i18n";
import { buildLandingLabels } from "@/src/modules/experience/localize";
import {
  ArchiveLandingScreen,
  type ArchiveCardItem,
} from "@/src/modules/experience/ui/consumer";
import {
  countVerifiedScholars,
  getUserProfilesByIds,
} from "@/src/modules/identity/application/auth-service";
import { buildPageMetadata } from "@/src/shared/site-metadata";

import { getLocaleFromParams } from "../../i18n";

import { ConsumerShellServer } from "../../consumer-shell-server";

export const revalidate = 60;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const locale = await getLocaleFromParams(params);

  return buildPageMetadata({
    locale,
    path: "/",
    title: t(locale, "marketing.landing.metaTitle"),
    description: t(locale, "marketing.landing.metaDescription"),
  });
}

/**
 * Root entry point (`/`): the public cinematic Archive landing — a featured-research hero, curated
 * research episodes, the scholarly ecosystem overview, and the institutional inquiry desk. A signed-in
 * member is redirected to their reading desk (`/home`) by the page-edge Worker before the cache
 * (`cacheable-public-surface.md` §7.2), so the page is a pure Lane B artifact with no client hole.
 */
export default async function RootArchiveHomePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const locale = await getLocaleFromParams(params);
  const [publishedPage, episodeCount, scholarCount] = await Promise.all([
    listPublishedItems({ limit: 12 }),
    countPublishedItems(),
    countVerifiedScholars(),
  ]);

  const published = publishedPage.items;
  const authorIds = published
    .map((item) => item.authorId)
    .filter((id): id is string => Boolean(id));
  const profiles = authorIds.length > 0 ? await getUserProfilesByIds(authorIds) : [];
  const authorMap = new Map(profiles.map((p) => [p.id, p.displayName]));

  const items: ArchiveCardItem[] = published.map((item) => ({
    id: item.id,
    title: item.title,
    abstract: item.abstract,
    summaryBn: item.summaryBn,
    tags: item.tags,
    sourceLanguage: item.sourceLanguage,
    authorId: item.authorId,
    authorName: (item.authorId && authorMap.get(item.authorId)) || "Okkhor Editorial Fellow",
    publishedAt: item.publishedAt ?? item.createdAt,
    sourceUrl: item.sourceUrl,
  }));

  return (
    <ConsumerShellServer locale={locale}>
      <ArchiveLandingScreen
        items={items}
        labels={buildLandingLabels(locale)}
        stats={{ episodeCount, scholarCount }}
      />
    </ConsumerShellServer>
  );
}
