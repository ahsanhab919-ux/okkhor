import {
  listDistinctPublishedTags,
  listPublishedItems,
} from "@/src/modules/content/application/content-service";
import type {
  ArchiveCardItem,
  DisciplineFacet,
} from "@/src/modules/experience/ui/consumer/catalog-types";
import { WatchScreen } from "@/src/modules/experience/ui/consumer/watch-screen";
import { listPublishedEpisodes } from "@/src/modules/episodes/application/episode-service";
import { getUserProfilesByIds } from "@/src/modules/identity/application/auth-service";
import { listSavedItems } from "@/src/modules/library/application/library-service";

import { getSettingsViewer } from "../../settings-session";

import { ConsumerShellServer } from "../consumer-shell-server";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Watch · Okkhor",
  description:
    "Research-paper-backed video explainers, with bilingual Bangla notes and the original study linked on every page.",
};

export default async function ArchivePage({
  searchParams,
}: {
  searchParams?: Promise<{ q?: string; tag?: string }>;
}) {
  const [viewer, publishedPage, tagCounts, episodePage, params] = await Promise.all([
    getSettingsViewer(),
    listPublishedItems({ limit: 50 }),
    listDistinctPublishedTags(),
    listPublishedEpisodes({ limit: 50 }),
    searchParams ?? Promise.resolve({} as { q?: string; tag?: string }),
  ]);
  const published = publishedPage.items;

  const heroPlaybackByItemId = new Map(
    episodePage.episodes.map((entry) => [
      entry.researchItemId,
      {
        episodeId: entry.id,
        videoProvider: entry.videoProvider,
        videoReference: entry.videoReference,
      },
    ]),
  );

  // The real runtime of each published episode, so the catalog's length filter and duration sort
  // reflect the video that actually plays instead of a synthesized number.
  const episodeDurationByItemId = new Map(
    episodePage.episodes
      .filter((entry): entry is typeof entry & { durationSeconds: number } =>
        typeof entry.durationSeconds === "number" && entry.durationSeconds > 0,
      )
      .map((entry) => [entry.researchItemId, entry.durationSeconds]),
  );

  const authorIds = published
    .map((item) => item.authorId)
    .filter((id): id is string => Boolean(id));
  const [profiles, savedRows] = await Promise.all([
    authorIds.length > 0 ? getUserProfilesByIds(authorIds) : Promise.resolve([]),
    viewer
      ? listSavedItems({ id: viewer.user.id, roles: viewer.user.roles }, { limit: 50 })
      : Promise.resolve([]),
  ]);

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

  const disciplines: DisciplineFacet[] = tagCounts.map((entry) => ({
    name: entry.tag,
    count: entry.count,
  }));

  return (
    <ConsumerShellServer>
      <WatchScreen
        disciplines={disciplines}
        episodeDurationByItemId={episodeDurationByItemId}
        heroPlaybackByItemId={heroPlaybackByItemId}
        initialQuery={params?.q}
        initialSavedIds={savedRows.map((row) => row.itemId)}
        initialTag={params?.tag}
        isAuthenticated={Boolean(viewer)}
        items={items}
      />
    </ConsumerShellServer>
  );
}
