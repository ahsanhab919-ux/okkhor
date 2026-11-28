import React from "react";

import { getPublishedItemsByIds } from "@/src/modules/content/application/content-service";
import { listSessions } from "@/src/modules/sessions/application/session-service";
import { SessionList, type SessionListEntry } from "@/src/modules/sessions/ui/session-list";

import { getSessionsViewer } from "../sessions-session";

export const dynamic = "force-dynamic";

/**
 * The sessions list. A member sees every scheduled session soonest-first, each linking to its detail
 * page; the research item's title is resolved here in the composition root, because the `sessions`
 * module stores only the bare `researchItemId` (`journal-club-sessions-slice.md` §8).
 */
export default async function SessionsPage() {
  const viewer = await getSessionsViewer();

  if (!viewer) {
    return (
      <section className="content-band" role="alert">
        <div className="section-heading">
          <div>
            <p className="eyebrow eyebrow--blue">Restricted</p>
            <h2>Sign in to view sessions</h2>
          </div>
          <p>Sign in to see the journal-club schedule and to RSVP.</p>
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
          <p className="eyebrow eyebrow--blue">Live Reading</p>
          <h1 className="page-hero__title">Journal Club Sessions</h1>
          <p className="page-hero__lead">
            Scheduled readings on published research items, soonest first. Open a session to RSVP and see
            its join details.
          </p>
        </div>
      </header>

      <SessionList entries={entries} />
    </section>
  );
}
