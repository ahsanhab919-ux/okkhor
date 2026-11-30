import { redirect } from "next/navigation";

import { listPublishedItems } from "@/src/modules/content/application/content-service";
import {
  GuestLandingHero,
  MasterArchiveScreen,
  type ArchiveCardItem,
} from "@/src/modules/experience/ui/consumer";
import { getUserProfilesByIds } from "@/src/modules/identity/application/auth-service";

import { getLocale } from "../i18n";
import { getSettingsViewer } from "../settings-session";

import { ConsumerShellServer } from "./consumer-shell-server";
import { getGuestHeroLabels } from "./okhor-copy";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Okkhor — Bilingual Research Archive",
  description:
    "Explore curated bilingual research monographs, Bangla comprehension guides, and verified scholars on Okkhor.",
};

/**
 * Root entry point (`/`): signed-in members land directly on their personal reading desk (`/home`),
 * while public visitors experience the Okkhor landing hero and Consumer Archive inside the Tailwind 4 shell.
 */
export default async function RootArchiveHomePage({
  searchParams,
}: {
  searchParams?: Promise<{ q?: string; tag?: string }>;
}) {
  const [viewer, locale, publishedPage, params] = await Promise.all([
    getSettingsViewer(),
    getLocale(),
    listPublishedItems({ limit: 50 }),
    searchParams ?? Promise.resolve({} as { q?: string; tag?: string }),
  ]);

  if (viewer) {
    redirect("/home");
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
    <ConsumerShellServer>
      <GuestLandingHero labels={getGuestHeroLabels(locale)} publishedCount={items.length} />
      <MasterArchiveScreen
        embeddedBelowHero
        initialQuery={params?.q}
        initialSavedIds={[]}
        initialTag={params?.tag}
        isAuthenticated={false}
        items={items}
      />
    </ConsumerShellServer>
  );
}
