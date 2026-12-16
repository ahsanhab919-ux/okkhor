import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";

import {
  getPublishedItem,
  listPublishedItems,
} from "@/src/modules/content/application/content-service";
import { listPublishedEpisodes } from "@/src/modules/episodes/application/episode-service";
import { resolvePlaybackAccess } from "@/src/modules/episodes/application/playback-access";
import { buildWatchTitleLabels } from "@/src/modules/experience/localize";
import type { ArchiveCardItem } from "@/src/modules/experience/ui/consumer/catalog-types";
import { resolveResearchCover } from "@/src/modules/experience/ui/consumer/cover-art";
import { resolvePlaybackSource } from "@/src/modules/experience/ui/consumer/playback-source";
import { WatchTitleScreen } from "@/src/modules/experience/ui/consumer/watch-title-screen";
import { getUserProfilesByIds } from "@/src/modules/identity/application/auth-service";
import { isItemSaved } from "@/src/modules/library/application/library-service";
import { hasActiveAccess } from "@/src/modules/membership/application/access-service";
import { getMembershipState } from "@/src/modules/membership/application/membership-service";
import { resolveTierPolicy } from "@/src/modules/membership/domain/membership-tiers";
import { getWatchProgress } from "@/src/modules/watch-progress/application/watch-progress-service";
import { buildPageMetadata } from "@/src/shared/site-metadata";

import { getSettingsViewer } from "../../../../settings-session";
import { resolveDeviceAllowedForViewer } from "../../../../viewer-access";

import { getLocaleFromParams } from "../../../../i18n";

import { ConsumerShellServer } from "../../../../consumer-shell-server";

export const dynamic = "force-dynamic";

const CAPTION_LABELS: Record<"bn" | "en", string> = {
  en: "English",
  bn: "বাংলা",
};

/**
 * `getPublishedItem` is read by both the page and `generateMetadata` in one request; React's `cache`
 * dedupes the lookup so the watch page still performs a single content read.
 */
const loadPublishedItem = cache(getPublishedItem);

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string; locale: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const locale = await getLocaleFromParams(params);

  try {
    const item = await loadPublishedItem(id);
    return buildPageMetadata({
      locale,
      path: `/archive/${id}`,
      title: `${item.title} · Okkhor`,
      description: item.abstract.slice(0, 160),
    });
  } catch {
    return { title: "Research Monograph · Okkhor" };
  }
}

/**
 * The public Watch title page. The catalog links a published monograph by its own id, so this page
 * resolves the monograph first and then the episode that explains it (`researchItemId`), keeping a
 * single id space for `/archive/{id}`. The episode resolves to plain strings for the player island
 * (`ADR-002`); a monograph with no published episode still renders its tabs, with the poster state
 * instead of a video.
 */
export default async function ArchiveTitlePage({
  params,
}: {
  params: Promise<{ id: string; locale: string }>;
}) {
  const { id } = await params;
  const locale = await getLocaleFromParams(params);
  let item;

  try {
    item = await loadPublishedItem(id);
  } catch {
    notFound();
  }

  const [viewer, publishedPage, episodePage] = await Promise.all([
    getSettingsViewer(),
    listPublishedItems({ limit: 30 }),
    listPublishedEpisodes({ limit: 50 }),
  ]);
  const published = publishedPage.items;
  const episodesByItemId = new Map(
    episodePage.episodes.map((entry) => [entry.researchItemId, entry]),
  );
  const episode = episodesByItemId.get(item.id);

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

  const [profiles, saved, resume] = await Promise.all([
    authorIds.length > 0 ? getUserProfilesByIds(authorIds) : Promise.resolve([]),
    viewer
      ? isItemSaved({ id: viewer.user.id, roles: viewer.user.roles }, item.id)
      : Promise.resolve(false),
    viewer && episode
      ? getWatchProgress({ id: viewer.user.id, roles: viewer.user.roles }, episode.id)
      : Promise.resolve(undefined),
  ]);

  const hasAccess = viewer ? await hasActiveAccess(viewer.user.id) : false;
  // The tier's quality cap (§4.5-4): a free viewer is capped at the lowest tier's height.
  const membership = viewer ? await getMembershipState(viewer.user.id) : undefined;
  const maxVideoHeight = resolveTierPolicy(
    membership?.status === "active" ? membership.tier : undefined,
  ).maxVideoHeight;
  const deviceAllowed = viewer ? await resolveDeviceAllowedForViewer(viewer.user.id) : undefined;
  const playback = episode
    ? resolvePlaybackAccess(episode, { hasActiveAccess: hasAccess, deviceAllowed })
    : undefined;
  // A monograph with no published episode has no playback decision to report, so `canWatch` stays
  // unknown and the player falls back to its "not available yet" state instead of asserting a lock.
  const canWatch = playback?.allowed;

  // Only an unfinished position is worth resuming; device-local storage still takes precedence in
  // the player, so this is the cross-device fallback rather than an override.
  const resumeLimit = episode?.durationSeconds ? episode.durationSeconds * 0.95 : undefined;
  const initialResumeSeconds =
    resume &&
    !resume.completedAt &&
    resume.positionSeconds > 0 &&
    (resumeLimit === undefined || resume.positionSeconds < resumeLimit)
      ? resume.positionSeconds
      : undefined;

  const authorMap = new Map(profiles.map((profile) => [profile.id, profile.displayName]));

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

  const captions = (episode?.captionTracks ?? [])
    .filter((track) => Boolean(track.providerReference))
    .map((track) => ({
      language: track.language,
      label: CAPTION_LABELS[track.language],
      src: track.providerReference as string,
    }));

  const nextUpItem = relatedRaw.find((candidate) => episodesByItemId.has(candidate.id));

  return (
    <ConsumerShellServer locale={locale}>
      <WatchTitleScreen
        title={{
          id: item.id,
          title: item.title,
          description: episode?.description,
          discipline: item.tags[0] ?? "General",
          durationSeconds: episode?.durationSeconds,
          publishedAt: item.publishedAt ?? item.createdAt,
          accessLevel: episode?.accessLevel,
          posterSrc: resolveResearchCover(item),
          captions,
          notesEn: episode?.notesEn ?? "",
          notesBn: episode?.notesBn ?? "",
          abstract: item.abstract,
          summaryBn: item.summaryBn,
          authorName: toCard(item).authorName,
          tags: episode ? Array.from(new Set([...item.tags, ...episode.tags])) : item.tags,
        }}
        paper={{
          title: item.title,
          abstract: item.abstract,
          summaryBn: item.summaryBn,
          sourceUrl: item.sourceUrl,
        }}
        related={relatedRaw.map(toCard)}
        initialSaved={saved}
        isAuthenticated={Boolean(viewer)}
        canWatch={canWatch}
        playback={
          canWatch
            ? resolvePlaybackSource({
                episodeId: episode?.id,
                videoProvider: episode?.videoProvider,
                videoReference: episode?.videoReference,
              })
            : { kind: "unavailable" }
        }
        nextUp={
          nextUpItem
            ? {
                id: nextUpItem.id,
                title: nextUpItem.title,
                posterSrc: resolveResearchCover(nextUpItem),
              }
            : undefined
        }
        episodeId={episode?.id}
        streamEpisodeId={episode?.accessLevel === "members_only" ? episode.id : undefined}
        initialResumeSeconds={initialResumeSeconds}
        maxVideoHeight={maxVideoHeight}
        labels={buildWatchTitleLabels(locale)}
      />
    </ConsumerShellServer>
  );
}
