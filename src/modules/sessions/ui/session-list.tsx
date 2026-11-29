import Link from "next/link";
import React from "react";

import { Icon } from "@/src/modules/experience/ui";
import type { SessionSummary } from "@/src/modules/sessions/domain/session-types";

export type SessionListEntry = {
  session: SessionSummary;
  /** The linked research item's title, resolved in the composition root; omitted when unresolved. */
  researchItemTitle?: string;
};

/** The localized copy the sessions grid renders, resolved server-side. */
export type SessionListLabels = {
  emptyLead: string;
  emptyLink: string;
  emptyTrail: string;
  cancelled: string;
  /** The `On {title}` template, filled per item by the island. */
  on: string;
  /** The `{count} going` template, filled per item by the island. */
  going: string;
  view: string;
};

function scheduleLabel(session: SessionSummary, labels: SessionListLabels) {
  if (session.status === "cancelled") {
    return labels.cancelled;
  }

  return session.scheduledAt.slice(0, 10);
}

/**
 * The sessions list: each entry links to `/sessions/[id]` and shows its derived going count. An
 * empty list shows an empty state (`journal-club-sessions-slice.md` §8).
 */
export function SessionList({ entries, labels }: { entries: SessionListEntry[]; labels: SessionListLabels }) {
  if (entries.length === 0) {
    return (
      <p>
        {labels.emptyLead}{" "}
        <Link className="inline-link" href="/content">
          {labels.emptyLink}
        </Link>{" "}
        {labels.emptyTrail}
      </p>
    );
  }

  return (
    <div className="archive-grid">
      {entries.map(({ session, researchItemTitle }) => (
        <article key={session.id} className="archive-card">
          <div className="archive-card__body">
            <div>
              <span className="pill">{scheduleLabel(session, labels)}</span>
            </div>
            <h3>{session.title}</h3>
            <p>{session.location}</p>
            {researchItemTitle ? <p>{labels.on.replace("{title}", researchItemTitle)}</p> : null}

            <div className="discussion-card__actions">
              <span className="pill">{labels.going.replace("{count}", String(session.goingCount))}</span>
              <Link className="inline-link" href={`/sessions/${session.id}`}>
                {labels.view}
                <Icon className="icon-sm" name="arrow-right" />
              </Link>
            </div>
          </div>
        </article>
      ))}
    </div>
  );
}
