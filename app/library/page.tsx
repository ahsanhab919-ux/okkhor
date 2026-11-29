import React from "react";

import { getPublishedItemsByIds } from "@/src/modules/content/application/content-service";
import { t } from "@/src/modules/experience/i18n";
import { listSavedItems } from "@/src/modules/library/application/library-service";
import { LibraryList, type LibraryEntry } from "@/src/modules/library/ui/library-list";

import { getLocale } from "../i18n";
import { getLibraryViewer } from "../library-session";

export const dynamic = "force-dynamic";

/**
 * The library page, aligned to the Stitch "Saved Archives" screen: a breadcrumb hero over the
 * saved-items grid. The library module returns only saves, so clusters, sort tabs and pagination —
 * none of which the domain backs — are deliberately omitted.
 */
export default async function LibraryPage() {
  const locale = await getLocale();
  const viewer = await getLibraryViewer();
  const saves = viewer ? await listSavedItems(viewer.actor, { limit: 20 }) : [];
  const items = await getPublishedItemsByIds(saves.map((save) => save.itemId));
  const byId = new Map(items.map((item) => [item.id, item]));
  const entries: LibraryEntry[] = saves.flatMap((save) => {
    const item = byId.get(save.itemId);

    return item ? [{ item, savedAt: save.savedAt }] : [];
  });

  return (
    <div className="library-page">
      <section className="library-hero">
        <nav aria-label={t(locale, "library.breadcrumbAria")} className="library-hero__crumbs">
          <span>{t(locale, "library.crumb.personal")}</span>
          <span aria-hidden="true">›</span>
          <span className="library-hero__crumb-current">{t(locale, "library.crumb.current")}</span>
        </nav>
        <h1 className="library-hero__title">{t(locale, "library.hero.title")}</h1>
        <p className="library-hero__lead">{t(locale, "library.hero.lead")}</p>
        {entries.length > 0 ? (
          <span className="library-hero__count">
            {entries.length === 1
              ? t(locale, "library.hero.count.one", { count: entries.length })
              : t(locale, "library.hero.count.other", { count: entries.length })}
          </span>
        ) : null}
      </section>

      <LibraryList
        entries={entries}
        labels={{
          emptyLead: t(locale, "library.list.emptyLead"),
          emptyLink: t(locale, "library.list.emptyLink"),
          emptyTrail: t(locale, "library.list.emptyTrail"),
          badge: t(locale, "library.list.badge"),
          savedOn: t(locale, "library.list.savedOn"),
          readSummary: t(locale, "library.list.readSummary"),
          remove: {
            remove: t(locale, "library.list.remove"),
            removing: t(locale, "library.list.removing"),
            error: t(locale, "library.list.removeError"),
          },
        }}
      />
    </div>
  );
}
