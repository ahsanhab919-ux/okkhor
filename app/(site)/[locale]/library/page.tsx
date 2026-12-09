import { getPublishedItemsByIds } from "@/src/modules/content/application/content-service";
import {
  LibraryScreen,
  type LibraryEntry,
  type LibraryScreenLabels,
} from "@/src/modules/experience/ui/consumer";
import { t, type Locale } from "@/src/modules/experience/i18n";
import { listSavedItems } from "@/src/modules/library/application/library-service";

import { getLocaleFromParams } from "../../../i18n";
import { getLibraryViewer } from "../../../library-session";
import { ConsumerShellServer } from "../../../consumer-shell-server";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "My Library · Okkhor",
  description: "Your saved research items, kept newest-saved first.",
};

/** Resolves the `My Library` copy (hero, count, grid, remove island) for the active locale. */
function buildLabels(locale: Locale, count: number): LibraryScreenLabels {
  return {
    crumbAria: t(locale, "library.breadcrumbAria"),
    crumbPersonal: t(locale, "library.crumb.personal"),
    crumbCurrent: t(locale, "library.crumb.current"),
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
  };
}

/**
 * The `okhor-new` `My Library` (`ADR-010` rollout step 6). It reads the viewer's saves through the
 * library application service and the saved items' live fields through the content module — both at
 * the composition root — and drops any save whose item is no longer published. The screen renders
 * only real fields: the library module returns saves, so clusters, sort tabs, and pagination are
 * deliberately omitted rather than faked. Labels are resolved server-side (`ADR-002`).
 */
export default async function LibraryPage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = await getLocaleFromParams(params);
  const viewer = await getLibraryViewer();
  const saves = viewer ? await listSavedItems(viewer.actor, { limit: 20 }) : [];
  const items = await getPublishedItemsByIds(saves.map((save) => save.itemId));
  const byId = new Map(items.map((item) => [item.id, item]));
  const entries: LibraryEntry[] = saves.flatMap((save) => {
    const item = byId.get(save.itemId);

    return item
      ? [
          {
            item: {
              id: item.id,
              title: item.title,
              summaryBn: item.summaryBn,
              sourceLanguage: item.sourceLanguage,
              tags: item.tags,
            },
            savedAt: save.savedAt,
          },
        ]
      : [];
  });

  return (
    <ConsumerShellServer locale={locale}>
      <LibraryScreen entries={entries} labels={buildLabels(locale, entries.length)} />
    </ConsumerShellServer>
  );
}
