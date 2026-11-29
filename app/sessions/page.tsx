import React from "react";

import { getPublishedItemsByIds } from "@/src/modules/content/application/content-service";
import { t } from "@/src/modules/experience/i18n";
import { listSessions } from "@/src/modules/sessions/application/session-service";
import { SessionList, type SessionListEntry } from "@/src/modules/sessions/ui/session-list";

import { getLocale } from "../i18n";
import { getSessionsViewer } from "../sessions-session";

export const dynamic = "force-dynamic";

/**
 * The sessions list. A member sees every scheduled session soonest-first, each linking to its detail
 * page; the research item's title is resolved here in the composition root, because the `sessions`
 * module stores only the bare `researchItemId` (`journal-club-sessions-slice.md` §8).
 */
export default async function SessionsPage() {
  const locale = await getLocale();
  const viewer = await getSessionsViewer();

  if (!viewer) {
    return (
      <section className="content-band" role="alert">
        <div className="section-heading">
          <div>
            <p className="eyebrow eyebrow--blue">{t(locale, "library.sessions.restricted.eyebrow")}</p>
            <h2>{t(locale, "library.sessions.restricted.title")}</h2>
          </div>
          <p>{t(locale, "library.sessions.restricted.lead")}</p>
        </div>
      </section>
    );
  }

  const sessions = await listSessions({ limit: 20 });
  const researchItemIds = Array.from(new Set(sessions.map((session) => session.researchItemId)));
  const items = await getPublishedItemsByIds(researchItemIds);
  const titleById = new Map(items.map((item) => [item.id, item.title]));
  const entries: SessionListEntry[] = sessions.map((session) => ({
    session,
    researchItemTitle: titleById.get(session.researchItemId),
  }));

  return (
    <section className="content-band">
      <header className="page-hero">
        <div>
          <p className="eyebrow eyebrow--blue">{t(locale, "library.sessions.hero.eyebrow")}</p>
          <h1 className="page-hero__title">{t(locale, "library.sessions.hero.title")}</h1>
          <p className="page-hero__lead">{t(locale, "library.sessions.hero.lead")}</p>
        </div>
      </header>

      <SessionList
        entries={entries}
        labels={{
          emptyLead: t(locale, "library.sessions.list.emptyLead"),
          emptyLink: t(locale, "library.sessions.list.emptyLink"),
          emptyTrail: t(locale, "library.sessions.list.emptyTrail"),
          cancelled: t(locale, "library.sessions.list.cancelled"),
          on: t(locale, "library.sessions.list.on"),
          going: t(locale, "library.sessions.list.going"),
          view: t(locale, "library.sessions.list.view"),
        }}
      />
    </section>
  );
}
