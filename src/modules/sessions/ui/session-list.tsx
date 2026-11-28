import Link from "next/link";
import React from "react";

import { Icon } from "@/src/modules/experience/ui";
import type { SessionSummary } from "@/src/modules/sessions/domain/session-types";

export type SessionListEntry = {
  session: SessionSummary;
  /** The linked research item's title, resolved in the composition root; omitted when unresolved. */
  researchItemTitle?: string;
};

function scheduleLabel(session: SessionSummary) {
  if (session.status === "cancelled") {
    return "Cancelled";
  }

  return session.scheduledAt.slice(0, 10);
}

/**
 * The sessions list: each entry links to `/sessions/[id]` and shows its derived going count. An
 * empty list shows an empty state (`journal-club-sessions-slice.md` §8).
 */
export function SessionList({ entries }: { entries: SessionListEntry[] }) {
  if (entries.length === 0) {
    return (
      <p>
        No sessions are scheduled yet. When a scholar opens a{" "}
        <Link className="inline-link" href="/content">
          journal-club session
        </Link>{" "}
        on a research item it will appear here.
      </p>
    );
  }

  return (
    <div className="archive-grid">
      {entries.map(({ session, researchItemTitle }) => (
        <article key={session.id} className="archive-card">
          <div className="archive-card__body">
            <div>
              <span className="pill">{scheduleLabel(session)}</span>
            </div>
            <h3>{session.title}</h3>
            <p>{session.location}</p>
            {researchItemTitle ? <p>On {researchItemTitle}</p> : null}

            <div className="discussion-card__actions">
              <span className="pill">{session.goingCount} going</span>
              <Link className="inline-link" href={`/sessions/${session.id}`}>
                View session
                <Icon className="icon-sm" name="arrow-right" />
              </Link>
            </div>
          </div>
        </article>
      ))}
    </div>
  );
}
