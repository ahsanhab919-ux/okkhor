import Link from "next/link";
import { notFound } from "next/navigation";
import React from "react";

import { getPublishedItemsByIds } from "@/src/modules/content/application/content-service";
import { getPublicProfile } from "@/src/modules/identity/application/auth-service";
import { getSessionDetail } from "@/src/modules/sessions/application/session-service";
import { SessionError } from "@/src/modules/sessions/domain/session-errors";
import { SessionActions } from "@/src/modules/sessions/ui/session-actions";

import { getSessionsViewer } from "../../sessions-session";

export const dynamic = "force-dynamic";

type SessionPageProps = {
  params: Promise<{ id: string }>;
};

/**
 * The session detail. Stitch has no dedicated session screen, so this carries the community thread
 * language — a bordered lead block with its meta pills — rather than inventing a separate system.
 * The detail read returns a going **count** and the caller's own RSVP, never another member's
 * identity and never the not-going list (`journal-club-sessions-slice.md` §7, §12).
 */
export default async function SessionPage({ params }: SessionPageProps) {
  const { id } = await params;
  const viewer = await getSessionsViewer();
  // An anonymous visitor can never match a stored RSVP, so an empty id resolves no `callerRsvp`.
  const actor = viewer?.actor ?? { id: "", roles: [] };

  const session = await getSessionDetail(actor, id).catch((error: unknown) => {
    if (error instanceof SessionError && error.code === "SESSION_NOT_FOUND") {
      notFound();
    }

    throw error;
  });

  const [item] = await getPublishedItemsByIds([session.researchItemId]);
  const host = await getPublicProfile(session.hostId);
  const cancelled = session.status === "cancelled";

  return (
    <div className="thread-page">
      <header className="thread-hero">
        <div className="thread-hero__meta">
          <span className="pill">{cancelled ? "Cancelled" : "Scheduled"}</span>
          <span className="thread-hero__ago">Scheduled {session.scheduledAt.slice(0, 10)}</span>
        </div>
        <h1 className="thread-hero__title">{session.title}</h1>
        <Link className="inline-link" href="/sessions">
          Back to sessions
        </Link>
      </header>

      <article className="thread-post">
        <p>{session.description || "No description was added for this session."}</p>
        <dl className="config-list">
          <div className="config-row">
            <dt>When</dt>
            <dd>{session.scheduledAt}</dd>
          </div>
          <div className="config-row">
            <dt>Duration</dt>
            <dd>{session.durationMinutes} minutes</dd>
          </div>
          <div className="config-row">
            <dt>Location</dt>
            <dd>{session.location}</dd>
          </div>
          <div className="config-row">
            <dt>Host</dt>
            <dd>{host ? host.displayName : "A member"}</dd>
          </div>
          <div className="config-row">
            <dt>Going</dt>
            <dd>
              {session.goingCount} {session.goingCount === 1 ? "member" : "members"}
            </dd>
          </div>
          {item ? (
            <div className="config-row">
              <dt>On</dt>
              <dd>
                <Link className="inline-link" href={`/content/${item.id}`}>
                  {item.title}
                </Link>
              </dd>
            </div>
          ) : null}
        </dl>
      </article>

      {viewer ? (
        <SessionActions initialRsvp={session.callerRsvp} sessionId={session.id} status={session.status} />
      ) : (
        <p className="session-banner" role="status">
          Sign in to RSVP to this session.
        </p>
      )}
    </div>
  );
}
