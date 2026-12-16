import {
  listDistinctPublishedTags,
  listPublishedItems,
  listPublishedItemsByTag,
} from "@/src/modules/content/application/content-service";
import type { PublishedItemsSort } from "@/src/modules/content/domain/content-types";
import type {
  ArchiveCardItem,
  ArchiveItemFacet,
  DisciplineFacet,
} from "@/src/modules/experience/ui/consumer/catalog-types";
import { WatchScreen } from "@/src/modules/experience/ui/consumer/watch-screen";
import { t, type Locale } from "@/src/modules/experience/i18n";
import { listPublishedEpisodes } from "@/src/modules/episodes/application/episode-service";
import { getUserProfilesByIds } from "@/src/modules/identity/application/auth-service";

import { ConsumerShellServer } from "../../../consumer-shell-server";

export const ARCHIVE_PAGE_SIZE = 50;

export type ArchiveSearchParams = {
  q?: string;
  tag?: string;
  discipline?: string;
  sort?: string;
  cursor?: string;
};

export function resolveSort(value?: string): PublishedItemsSort {
  return value === "oldest" || value === "title" ? value : "newest";
}

/**
 * The Watch catalogue body, shared by `/archive` and its path-facet siblings
 * (`/archive/tag/<tag>`, `/archive/discipline/<discipline>`), so the three routes cannot fork
 * (ADR-012 2b).
 *
 * It takes no viewer input: the per-visitor save state is the `WatchScreen` island's own fetch
 * (`GET /api/library/items`), which is what makes the base list a shared artifact rather than a
 * per-visitor render (`cacheable-public-surface.md` §7.3).
 */
export async function ArchiveContent({
  locale,
  tag,
  discipline,
  query,
  sort,
  cursor,
}: {
  locale: Locale;
  tag?: string;
  discipline?: string;
  query?: string;
  sort: PublishedItemsSort;
  cursor?: string;
}) {
  const [publishedPage, tagCounts, episodePage] = await Promise.all([
    // A tag browse is served by the dedicated by-tag read; every other facet combines on the
    // filtered keyset read. Both are the real published catalogue.
    tag
      ? listPublishedItemsByTag(tag, { limit: ARCHIVE_PAGE_SIZE }).then((items) => ({
          items,
          nextCursor: undefined,
        }))
      : listPublishedItems({ limit: ARCHIVE_PAGE_SIZE, cursor, query, discipline, sort }),
    listDistinctPublishedTags(),
    listPublishedEpisodes({ limit: ARCHIVE_PAGE_SIZE }),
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

  // The real catalogue attributes (discipline, access level, runtime) of each published episode,
  // keyed by the monograph it explains — so the catalog's discipline rail, access filter, length
  // filter and duration sort reflect the video that actually plays instead of a synthesized number.
  const episodeFacetsByItemId = new Map<string, ArchiveItemFacet>(
    episodePage.episodes.map((entry) => [
      entry.researchItemId,
      {
        discipline: entry.discipline,
        accessLevel: entry.accessLevel,
        durationSeconds:
          typeof entry.durationSeconds === "number" && entry.durationSeconds > 0
            ? entry.durationSeconds
            : undefined,
      },
    ]),
  );

  const authorIds = published.map((item) => item.authorId).filter((id): id is string => Boolean(id));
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

  // The real published tags, shown by the catalog sidebar as its topic index.
  const tagFacets: DisciplineFacet[] = tagCounts.map((entry) => ({
    name: entry.tag,
    count: entry.count,
  }));

  // The real published disciplines, grouped from the published episodes so the sidebar's index is a
  // catalogue-wide facet rather than only the disciplines present on this page.
  const disciplineCounts = new Map<string, number>();
  for (const entry of episodePage.episodes) {
    if (entry.discipline) {
      disciplineCounts.set(entry.discipline, (disciplineCounts.get(entry.discipline) ?? 0) + 1);
    }
  }
  const disciplineFacets: DisciplineFacet[] = [...disciplineCounts.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

  return (
    <ConsumerShellServer locale={locale}>
      <WatchScreen
        labels={{
          eyebrow: t(locale, "content.hero.eyebrow"),
          title: t(locale, "content.catalogue.title"),
          lead: t(locale, "content.catalogue.lead"),
        }}
        tagFacets={tagFacets}
        disciplineFacets={disciplineFacets}
        episodeFacetsByItemId={episodeFacetsByItemId}
        heroPlaybackByItemId={heroPlaybackByItemId}
        initialQuery={query}
        initialTag={tag}
        initialDiscipline={discipline}
        initialSort={sort}
        nextCursor={publishedPage.nextCursor}
        initialSavedIds={[]}
        isAuthenticated={false}
        items={items}
      />
    </ConsumerShellServer>
  );
}
