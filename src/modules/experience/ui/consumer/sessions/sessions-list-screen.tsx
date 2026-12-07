"use client";

import Link from "next/link";

import type { SessionSummary } from "@/src/modules/sessions/domain/session-types";

/** A session plus the linked research item's title, resolved in the composition root. */
export type SessionsListEntry = {
  session: SessionSummary;
  researchItemTitle?: string;
};

/**
 * The sessions-list copy, resolved server-side so the catalog never enters the client bundle
 * (`ADR-002`). `on` and `going` keep their `{title}`/`{count}` placeholders, filled per entry.
 */
export type SessionsListLabels = {
  restrictedEyebrow: string;
  restrictedTitle: string;
  restrictedLead: string;
  heroEyebrow: string;
  heroTitle: string;
  heroLead: string;
  emptyLead: string;
  emptyLink: string;
  emptyTrail: string;
  cancelled: string;
  on: string;
  going: string;
  view: string;
};

function scheduleLabel(session: SessionSummary, labels: SessionsListLabels) {
  return session.status === "cancelled" ? labels.cancelled : session.scheduledAt.slice(0, 10);
}

/**
 * The `okhor-new` Journal Club sessions list. A member sees every scheduled session soonest-first,
 * each linking to its detail; an anonymous reader sees the restricted panel instead. The research
 * item's title is resolved in the composition root, since the `sessions` module stores only the bare
 * `researchItemId` (`journal-club-sessions-slice.md` §8).
 */
export function SessionsListScreen({
  entries,
  restricted,
  labels,
}: {
  entries: SessionsListEntry[];
  restricted: boolean;
  labels: SessionsListLabels;
}) {
  if (restricted) {
    return (
      <section
        className="p-8 rounded-3xl bg-surface-container border border-outline-variant/20 text-center"
        role="alert"
      >
        <span className="text-[11px] font-bold uppercase tracking-widest text-primary">
          {labels.restrictedEyebrow}
        </span>
        <h1 className="font-headline text-xl font-extrabold text-on-surface mt-2">
          {labels.restrictedTitle}
        </h1>
        <p className="text-sm text-on-surface-variant mt-2">{labels.restrictedLead}</p>
      </section>
    );
  }

  return (
    <div className="space-y-6">
      <section className="p-6 sm:p-8 rounded-3xl bg-gradient-to-br from-surface-container via-surface-container to-primary/10 border border-outline-variant/25">
        <span className="text-[11px] font-bold uppercase tracking-widest text-primary">
          {labels.heroEyebrow}
        </span>
        <h1 className="font-headline text-2xl sm:text-3xl font-extrabold tracking-tight text-on-surface mt-1">
          {labels.heroTitle}
        </h1>
        <p className="text-sm text-on-surface-variant mt-2 max-w-2xl">{labels.heroLead}</p>
      </section>

      {entries.length === 0 ? (
        <p className="p-8 rounded-2xl bg-surface-container border border-outline-variant/20 text-sm text-on-surface-variant text-center">
          {labels.emptyLead}{" "}
          <Link className="text-primary hover:underline font-bold" href="/archive">
            {labels.emptyLink}
          </Link>{" "}
          {labels.emptyTrail}
        </p>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-5">
          {entries.map(({ session, researchItemTitle }) => (
            <article
              className="p-5 rounded-2xl bg-surface-container border border-outline-variant/20 hover:border-primary/40 transition-colors flex flex-col gap-2"
              key={session.id}
            >
              <span className="self-start px-2.5 py-0.5 rounded-full bg-surface-container-high text-[10px] font-bold text-on-surface-variant">
                {scheduleLabel(session, labels)}
              </span>
              <h3 className="font-headline font-bold text-base text-on-surface">{session.title}</h3>
              <p className="text-xs text-on-surface-variant">{session.location}</p>
              {researchItemTitle ? (
                <p className="text-xs text-on-surface-variant">
                  {labels.on.replace("{title}", researchItemTitle)}
                </p>
              ) : null}

              <div className="mt-auto pt-3 border-t border-outline-variant/15 flex flex-wrap items-center justify-between gap-3">
                <span className="px-2.5 py-0.5 rounded-full bg-primary/15 text-primary text-[10px] font-bold">
                  {labels.going.replace("{count}", String(session.goingCount))}
                </span>
                <Link
                  className="inline-flex items-center gap-1.5 text-[11px] font-bold text-primary hover:underline"
                  href={`/sessions/${session.id}`}
                >
                  {labels.view}
                  <span className="material-symbols-outlined text-base">arrow_forward</span>
                </Link>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
