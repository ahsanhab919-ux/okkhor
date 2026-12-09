import { redirect } from "next/navigation";

import {
  countPublishedItems,
  listPublishedItems,
} from "@/src/modules/content/application/content-service";
import { localizePath } from "@/src/modules/platform/domain/locale-path";
import {
  ArchiveLandingScreen,
  type ArchiveCardItem,
} from "@/src/modules/experience/ui/consumer";
import {
  countVerifiedScholars,
  getUserProfilesByIds,
} from "@/src/modules/identity/application/auth-service";

import { getLocaleFromParams } from "../../i18n";
import { getSettingsViewer } from "../../settings-session";

import { ConsumerShellServer } from "../../consumer-shell-server";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Okkhor — Bilingual Research Archive",
  description:
    "Explore curated bilingual research monographs, Bangla comprehension guides, and verified scholars on Okkhor.",
};

/**
 * Root entry point (`/`): signed-in members land directly on their personal reading desk (`/home`),
 * while public visitors get the cinematic Archive landing — a featured-research hero, curated
 * research episodes, the scholarly ecosystem overview, and the institutional inquiry desk.
 */
export default async function RootArchiveHomePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const locale = await getLocaleFromParams(params);
  const [viewer, publishedPage, episodeCount, scholarCount] = await Promise.all([
    getSettingsViewer(),
    listPublishedItems({ limit: 12 }),
    countPublishedItems(),
    countVerifiedScholars(),
  ]);

  if (viewer) {
    redirect(localizePath(locale, "/home"));
  }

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
      <ArchiveLandingScreen items={items} stats={{ episodeCount, scholarCount }} />
    </ConsumerShellServer>
  );
}
