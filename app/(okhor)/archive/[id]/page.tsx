import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { getPublishedItem, listPublishedItems } from "@/src/modules/content/application/content-service";
import { EpisodeDetailScreen, type ArchiveCardItem } from "@/src/modules/experience/ui/consumer";
import { getUserProfilesByIds } from "@/src/modules/identity/application/auth-service";
import { isItemSaved } from "@/src/modules/library/application/library-service";

import { getSettingsViewer } from "../../../settings-session";

import { ConsumerShellServer } from "../../consumer-shell-server";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;

  try {
    const item = await getPublishedItem(id);
    return {
      title: `${item.title} · Okkhor Archive`,
      description: item.abstract.slice(0, 160),
    };
  } catch {
    return { title: "Research Monograph · Okkhor" };
  }
}

export default async function ArchiveEpisodeDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  let item;

  try {
    item = await getPublishedItem(id);
  } catch {
    notFound();
  }

  const [viewer, publishedPage] = await Promise.all([
    getSettingsViewer(),
    listPublishedItems({ limit: 30 }),
  ]);
  const published = publishedPage.items;

  const itemTags = new Set(item.tags.map((tag) => tag.toLowerCase()));
  const relatedRaw = published
    .filter((candidate) => candidate.id !== item.id)
    .map((candidate) => ({
      candidate,
      overlap: candidate.tags.filter((tag) => itemTags.has(tag.toLowerCase())).length,
    }))
    .sort((a, b) => b.overlap - a.overlap)
    .slice(0, 4)
    .map((entry) => entry.candidate);

  const authorIds = [item, ...relatedRaw]
    .map((entry) => entry.authorId)
    .filter((aid): aid is string => Boolean(aid));

  const [profiles, saved] = await Promise.all([
    authorIds.length > 0 ? getUserProfilesByIds(authorIds) : Promise.resolve([]),
    viewer
      ? isItemSaved({ id: viewer.user.id, roles: viewer.user.roles }, item.id)
      : Promise.resolve(false),
  ]);

  const authorMap = new Map(profiles.map((p) => [p.id, p.displayName]));

  const toCard = (entry: typeof item): ArchiveCardItem => ({
    id: entry.id,
    title: entry.title,
    abstract: entry.abstract,
    summaryBn: entry.summaryBn,
    tags: entry.tags,
    sourceLanguage: entry.sourceLanguage,
    authorId: entry.authorId,
    authorName: (entry.authorId && authorMap.get(entry.authorId)) || "Okkhor Editorial Fellow",
    publishedAt: entry.publishedAt ?? entry.createdAt,
    sourceUrl: entry.sourceUrl,
  });

  return (
    <ConsumerShellServer>
      <EpisodeDetailScreen
        initialSaved={saved}
        isAuthenticated={Boolean(viewer)}
        item={toCard(item)}
        relatedItems={relatedRaw.map(toCard)}
      />
    </ConsumerShellServer>
  );
}
