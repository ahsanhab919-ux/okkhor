import Link from "next/link";
import { notFound } from "next/navigation";
import React from "react";

import { getPublishedItemsByIds } from "@/src/modules/content/application/content-service";
import { t } from "@/src/modules/experience/i18n";
import { getPublicProfile } from "@/src/modules/identity/application/auth-service";
import { getSessionDetail } from "@/src/modules/sessions/application/session-service";
import { SessionError } from "@/src/modules/sessions/domain/session-errors";
import { SessionActions } from "@/src/modules/sessions/ui/session-actions";

import { getLocale } from "../../i18n";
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
  const locale = await getLocale();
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
          <span className="pill">
            {cancelled
              ? t(locale, "library.session.status.cancelled")
              : t(locale, "library.session.status.scheduled")}
          </span>
          <span className="thread-hero__ago">
            {t(locale, "library.session.scheduledAt", { date: session.scheduledAt.slice(0, 10) })}
          </span>
        </div>
        <h1 className="thread-hero__title">{session.title}</h1>
        <Link className="inline-link" href="/sessions">
          {t(locale, "library.session.back")}
        </Link>
      </header>

      <article className="thread-post">
        <p>{session.description || t(locale, "library.session.noDescription")}</p>
        <dl className="config-list">
          <div className="config-row">
            <dt>{t(locale, "library.session.when")}</dt>
            <dd>{session.scheduledAt}</dd>
          </div>
          <div className="config-row">
            <dt>{t(locale, "library.session.duration")}</dt>
            <dd>{t(locale, "library.session.durationValue", { minutes: session.durationMinutes })}</dd>
          </div>
          <div className="config-row">
            <dt>{t(locale, "library.session.location")}</dt>
            <dd>{session.location}</dd>
          </div>
          <div className="config-row">
            <dt>{t(locale, "library.session.host")}</dt>
            <dd>{host ? host.displayName : t(locale, "library.session.hostFallback")}</dd>
          </div>
          <div className="config-row">
            <dt>{t(locale, "library.session.going")}</dt>
            <dd>
              {session.goingCount === 1
                ? t(locale, "library.session.going.one", { count: session.goingCount })
                : t(locale, "library.session.going.other", { count: session.goingCount })}
            </dd>
          </div>
          {item ? (
            <div className="config-row">
              <dt>{t(locale, "library.session.on")}</dt>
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
        <SessionActions
          initialRsvp={session.callerRsvp}
          sessionId={session.id}
          status={session.status}
          labels={{
            cancelled: t(locale, "library.sessionActions.cancelled"),
            going: t(locale, "library.sessionActions.going"),
            notGoing: t(locale, "library.sessionActions.notGoing"),
            error: t(locale, "library.sessionActions.error"),
          }}
        />
      ) : (
        <p className="session-banner" role="status">
          {t(locale, "library.session.signInToRsvp")}
        </p>
      )}
    </div>
  );
}
