import { redirect } from "next/navigation";

import { getPublishedItemsByIds } from "@/src/modules/content/application/content-service";
import { getPublishedEpisode } from "@/src/modules/episodes/application/episode-service";
import {
  WatchHistoryScreen,
  type WatchHistoryEntry,
} from "@/src/modules/experience/ui/consumer/account/watch-history-screen";
import { resolveResearchCover } from "@/src/modules/experience/ui/consumer/cover-art";
import { listResumableWatchProgress } from "@/src/modules/watch-progress/application/watch-progress-service";

import { getSettingsViewer } from "../../../../settings-session";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Watch History · Okkhor",
  description: "Review your viewing activity and manage Continue Watching.",
};

export default async function AccountWatchHistoryPage() {
  const viewer = await getSettingsViewer();

  if (!viewer) {
    redirect("/auth?next=%2Faccount%2Fhistory");
  }

  const rows = await listResumableWatchProgress(
    { id: viewer.user.id, roles: viewer.user.roles },
    { limit: 50 },
  );

  const hydrated = await Promise.all(
    rows.map(async (row) => {
      try {
        const episode = await getPublishedEpisode(row.episodeId);
        return { row, episode };
      } catch {
        return undefined;
      }
    }),
  );

  const seen = new Set<string>();
  const refs: {
    itemId: string;
    positionSeconds: number;
    durationSeconds?: number;
    updatedAt: string;
  }[] = [];

  for (const entry of hydrated) {
    if (!entry || seen.has(entry.episode.researchItemId)) continue;
    seen.add(entry.episode.researchItemId);
    refs.push({
      itemId: entry.episode.researchItemId,
      positionSeconds: entry.row.positionSeconds,
      durationSeconds: entry.episode.durationSeconds,
      updatedAt: entry.row.updatedAt,
    });
  }

  const published =
    refs.length > 0 ? await getPublishedItemsByIds(refs.map((r) => r.itemId)) : [];
  const itemById = new Map(published.map((item) => [item.id, item]));

  const initialItems: WatchHistoryEntry[] = refs.flatMap((ref) => {
    const item = itemById.get(ref.itemId);
    if (!item) return [];
    return [
      {
        itemId: item.id,
        title: item.title,
        posterSrc: resolveResearchCover(item),
        positionSeconds: ref.positionSeconds,
        durationSeconds: ref.durationSeconds,
        updatedAt: ref.updatedAt,
      },
    ];
  });

  return <WatchHistoryScreen initialItems={initialItems} />;
}
