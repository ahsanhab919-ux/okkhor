import { getPublishedItemsByIds } from "@/src/modules/content/application/content-service";
import {
  SessionsListScreen,
  type SessionsListEntry,
  type SessionsListLabels,
} from "@/src/modules/experience/ui/consumer/sessions/sessions-list-screen";
import { t, type Locale } from "@/src/modules/experience/i18n";
import { listSessions } from "@/src/modules/sessions/application/session-service";

import { getLocaleFromParams } from "../../../i18n";
import { getSessionsViewer } from "../../../sessions-session";
import { ConsumerShellServer } from "../../../consumer-shell-server";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Journal Club Sessions · Okkhor",
  description: "Scheduled journal-club sessions on published research items, and your RSVP.",
};

/** Resolves the sessions-list copy (hero, restricted panel, grid) for the active locale. */
function buildLabels(locale: Locale): SessionsListLabels {
  return {
    restrictedEyebrow: t(locale, "library.sessions.restricted.eyebrow"),
    restrictedTitle: t(locale, "library.sessions.restricted.title"),
    restrictedLead: t(locale, "library.sessions.restricted.lead"),
    heroEyebrow: t(locale, "library.sessions.hero.eyebrow"),
    heroTitle: t(locale, "library.sessions.hero.title"),
    heroLead: t(locale, "library.sessions.hero.lead"),
    emptyLead: t(locale, "library.sessions.list.emptyLead"),
    emptyLink: t(locale, "library.sessions.list.emptyLink"),
    emptyTrail: t(locale, "library.sessions.list.emptyTrail"),
    cancelled: t(locale, "library.sessions.list.cancelled"),
    on: t(locale, "library.sessions.list.on"),
    going: t(locale, "library.sessions.list.going"),
    view: t(locale, "library.sessions.list.view"),
  };
}

/**
 * The `okhor-new` Journal Club sessions list (`ADR-010` rollout step 6). A member sees every
 * scheduled session soonest-first; the research item's title is resolved here in the composition
 * root, because the `sessions` module stores only the bare `researchItemId`
 * (`journal-club-sessions-slice.md` §8). An anonymous visitor sees the restricted panel, since the
 * edge middleware already rejects the route but the page re-checks defensively.
 */
export default async function SessionsPage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = await getLocaleFromParams(params);
  const viewer = await getSessionsViewer();

  if (!viewer) {
    return (
      <ConsumerShellServer locale={locale}>
        <SessionsListScreen entries={[]} labels={buildLabels(locale)} restricted />
      </ConsumerShellServer>
    );
  }

  const sessions = await listSessions({ limit: 20 });
  const researchItemIds = Array.from(new Set(sessions.map((session) => session.researchItemId)));
  const items = await getPublishedItemsByIds(researchItemIds);
  const titleById = new Map(items.map((item) => [item.id, item.title]));
  const entries: SessionsListEntry[] = sessions.map((session) => ({
    session,
    researchItemTitle: titleById.get(session.researchItemId),
  }));

  return (
    <ConsumerShellServer locale={locale}>
      <SessionsListScreen entries={entries} labels={buildLabels(locale)} restricted={false} />
    </ConsumerShellServer>
  );
}
