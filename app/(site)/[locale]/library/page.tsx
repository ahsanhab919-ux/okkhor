import { getPublishedItemsByIds } from "@/src/modules/content/application/content-service";
import { getPublishedEpisode } from "@/src/modules/episodes/application/episode-service";
import {
  LibraryScreen,
  type LibraryEntry,
  type LibraryResumeItem,
  type LibraryScreenLabels,
} from "@/src/modules/experience/ui/consumer/library/library-screen";
import { t, type Locale } from "@/src/modules/experience/i18n";
import { listSavedItems } from "@/src/modules/library/application/library-service";
import { listResumableWatchProgress } from "@/src/modules/watch-progress/application/watch-progress-service";

import { getLocaleFromParams } from "../../../i18n";
import { getLibraryViewer } from "../../../library-session";
import { ConsumerShellServer } from "../../../consumer-shell-server";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "My Library · Okkhor",
  description: "Your saved research items and the titles you have started watching, kept newest first.",
};

/** The Continue Watching tab shows at most this many resumable titles. */
const LIBRARY_RESUME_LIMIT = 20;

/** Resolves the `My Library` copy (hero, tabs, grids, remove island) for the active locale. */
function buildLabels(locale: Locale, count: number): LibraryScreenLabels {
  return {
    eyebrow: t(locale, "layout.library.eyebrow"),
    title: t(locale, "library.hero.title"),
    lead: t(locale, "library.hero.lead"),
    count: t(locale, count === 1 ? "library.hero.count.one" : "library.hero.count.other", { count }),
    emptyLead: t(locale, "library.list.emptyLead"),
    emptyLink: t(locale, "library.list.emptyLink"),
    emptyTrail: t(locale, "library.list.emptyTrail"),
    badge: t(locale, "library.list.badge"),
    savedOn: t(locale, "library.list.savedOn"),
    readSummary: t(locale, "library.list.readSummary"),
    remove: t(locale, "library.list.remove"),
    removing: t(locale, "library.list.removing"),
    removeError: t(locale, "library.list.removeError"),
    tabsAria: t(locale, "library.tabs.aria"),
    tabSaved: t(locale, "library.tabs.saved"),
    tabWatching: t(locale, "library.tabs.watching"),
    watchingEmptyLead: t(locale, "library.watching.emptyLead"),
    watchingEmptyLink: t(locale, "library.watching.emptyLink"),
    watchingEmptyTrail: t(locale, "library.watching.emptyTrail"),
    resume: t(locale, "library.watching.resume"),
  };
}

/**
 * The `okhor-new` `My Library` (`ADR-010` rollout step 6). It reads the viewer's saves through the
 * library application service and the saved items' live fields through the content module — both at
 * the composition root — and drops any save whose item is no longer published. The Continue Watching
 * tab reads the same member's account-backed resume state and hydrates each row to its episode (for
 * the linked item and runtime), so both tabs show only real fields. Labels are resolved server-side
 * (`ADR-002`).
 */
export default async function LibraryPage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = await getLocaleFromParams(params);
  const viewer = await getLibraryViewer();
  const saves = viewer ? await listSavedItems(viewer.actor, { limit: 20 }) : [];
  const resumeRows = viewer
    ? await listResumableWatchProgress(viewer.actor, { limit: LIBRARY_RESUME_LIMIT })
    : [];

  // Each resume row carries only an episode id, so hydrate it to the episode (for its linked research
  // item and runtime), then dedupe by research item while keeping the service's newest-watched-first
  // order. An episode that is no longer published has nothing to resume, so its row is dropped.
  const resumeEpisodes = await Promise.all(
    resumeRows.map(async (row) => {
      try {
        return { row, episode: await getPublishedEpisode(row.episodeId) };
      } catch {
        return undefined;
      }
    }),
  );

  const seenResumeItemIds = new Set<string>();
  const resumeRefs: { itemId: string; positionSeconds: number; durationSeconds?: number }[] = [];

  for (const entry of resumeEpisodes) {
    if (!entry || seenResumeItemIds.has(entry.episode.researchItemId)) {
      continue;
    }

    seenResumeItemIds.add(entry.episode.researchItemId);
    resumeRefs.push({
      itemId: entry.episode.researchItemId,
      positionSeconds: entry.row.positionSeconds,
      durationSeconds:
        typeof entry.episode.durationSeconds === "number" && entry.episode.durationSeconds > 0
          ? entry.episode.durationSeconds
          : undefined,
    });

    if (resumeRefs.length >= LIBRARY_RESUME_LIMIT) {
      break;
    }
  }

  const items = await getPublishedItemsByIds(
    Array.from(new Set([...saves.map((save) => save.itemId), ...resumeRefs.map((ref) => ref.itemId)])),
  );
  const byId = new Map(items.map((item) => [item.id, item]));

  const toSavedItem = (item: (typeof items)[number]): LibraryEntry["item"] => ({
    id: item.id,
    title: item.title,
    summaryBn: item.summaryBn,
    sourceLanguage: item.sourceLanguage,
    tags: item.tags,
  });

  const entries: LibraryEntry[] = saves.flatMap((save): LibraryEntry[] => {
    const item = byId.get(save.itemId);

    return item ? [{ item: toSavedItem(item), savedAt: save.savedAt }] : [];
  });

  const resumeItems: LibraryResumeItem[] = resumeRefs.flatMap((ref): LibraryResumeItem[] => {
    const item = byId.get(ref.itemId);

    return item
      ? [
          {
            ...toSavedItem(item),
            positionSeconds: ref.positionSeconds,
            durationSeconds: ref.durationSeconds,
          },
        ]
      : [];
  });

  return (
    <ConsumerShellServer locale={locale}>
      <LibraryScreen
        entries={entries}
        resumeItems={resumeItems}
        labels={buildLabels(locale, entries.length)}
      />
    </ConsumerShellServer>
  );
}
