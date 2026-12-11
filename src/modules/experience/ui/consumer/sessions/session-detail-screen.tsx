"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";

import type { RsvpStatus } from "@/src/modules/sessions/domain/session-types";

/** The session the detail screen renders, already reduced to plain data by the page. */
export type SessionDetailView = {
  id: string;
  title: string;
  description: string;
  scheduledAt: string;
  durationMinutes: number;
  location: string;
  status: "scheduled" | "cancelled";
  goingCount: number;
  callerRsvp?: RsvpStatus;
};

/** The RSVP island's copy, resolved server-side (`ADR-002`). */
export type SessionRsvpLabels = {
  cancelled: string;
  going: string;
  notGoing: string;
  error: string;
};

/**
 * The session-detail copy, resolved server-side so the catalog never enters the client bundle.
 * `scheduledAt`, `durationValue`, and `going` keep their placeholders, filled by the island.
 */
export type SessionDetailLabels = {
  statusScheduled: string;
  statusCancelled: string;
  scheduledAt: string;
  back: string;
  noDescription: string;
  when: string;
  duration: string;
  durationValue: string;
  location: string;
  host: string;
  hostFallback: string;
  goingLabel: string;
  going: string;
  on: string;
  signInToRsvp: string;
  signInToRsvpCta: string;
  rsvp: SessionRsvpLabels;
};

type ApiErrorShape = { error?: { message?: string } };

/** The RSVP island: one `RsvpStatus`, one POST to the unchanged endpoint, then a server refresh. */
function SessionRsvpControl({
  sessionId,
  initialRsvp,
  status,
  labels,
}: {
  sessionId: string;
  initialRsvp?: RsvpStatus;
  status: "scheduled" | "cancelled";
  labels: SessionRsvpLabels;
}) {
  const router = useRouter();
  const [rsvp, setRsvp] = useState<RsvpStatus | undefined>(initialRsvp);
  const [pending, setPending] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  if (status === "cancelled") {
    return (
      <p className="p-4 rounded-2xl bg-surface-container border border-outline-variant/20 text-sm text-on-surface-variant" role="status">
        {labels.cancelled}
      </p>
    );
  }

  async function choose(next: RsvpStatus) {
    if (pending) {
      return;
    }

    setPending(true);
    setErrorMessage("");

    try {
      const response = await fetch(`/api/sessions/${sessionId}/rsvp`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ status: next }),
      });

      if (!response.ok) {
        const payload = (await response.json().catch(() => undefined)) as ApiErrorShape | undefined;

        throw new Error(payload?.error?.message || labels.error);
      }

      setRsvp(next);
      router.refresh();
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : labels.error);
    } finally {
      setPending(false);
    }
  }

  const buttonClass = (active: boolean) =>
    `px-4 py-2.5 rounded-xl text-xs font-bold transition-colors disabled:opacity-60 ${
      active
        ? "bg-gradient-to-br from-primary-container to-primary text-on-primary-container shadow-md shadow-primary/15"
        : "bg-surface-container-high border border-outline-variant/25 text-on-surface hover:border-primary"
    }`;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2.5">
        <button
          aria-pressed={rsvp === "going"}
          className={buttonClass(rsvp === "going")}
          disabled={pending}
          onClick={() => void choose("going")}
          type="button"
        >
          {labels.going}
        </button>
        <button
          aria-pressed={rsvp === "not_going"}
          className={buttonClass(rsvp === "not_going")}
          disabled={pending}
          onClick={() => void choose("not_going")}
          type="button"
        >
          {labels.notGoing}
        </button>
      </div>
      {errorMessage ? (
        <p className="text-xs text-error" role="alert">
          {errorMessage}
        </p>
      ) : null}
    </div>
  );
}

/** One label/value row of the session's detail list. */
function DetailRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap gap-x-3 gap-y-1 py-2.5 border-b border-outline-variant/15 last:border-0">
      <dt className="text-[11px] font-bold uppercase tracking-wide text-outline w-28 shrink-0">{label}</dt>
      <dd className="text-sm text-on-surface">{children}</dd>
    </div>
  );
}

/**
 * The `okhor-new` session detail. Stitch has no dedicated session screen, so this carries the thread
 * language — a bordered lead block with its meta pills — rather than inventing a separate system.
 * The detail read returns a going **count** and the caller's own RSVP, never another member's
 * identity and never the not-going list (`journal-club-sessions-slice.md` §7, §12).
 */
export function SessionDetailScreen({
  session,
  hostName,
  item,
  signedIn,
  labels,
}: {
  session: SessionDetailView;
  hostName?: string;
  item?: { id: string; title: string };
  signedIn: boolean;
  labels: SessionDetailLabels;
}) {
  const cancelled = session.status === "cancelled";

  return (
    <div className="space-y-6">
      <section className="p-6 sm:p-8 rounded-3xl bg-gradient-to-br from-surface-container via-surface-container to-primary/10 border border-outline-variant/25">
        <div className="flex flex-wrap items-center gap-2">
          <span className="px-2.5 py-0.5 rounded-full bg-primary/15 text-primary text-[10px] font-bold uppercase tracking-wide">
            {cancelled ? labels.statusCancelled : labels.statusScheduled}
          </span>
          <span className="text-[11px] text-on-surface-variant">
            {labels.scheduledAt.replace("{date}", session.scheduledAt.slice(0, 10))}
          </span>
        </div>
        <h1 className="font-headline text-2xl sm:text-3xl font-extrabold tracking-tight text-on-surface mt-3">
          {session.title}
        </h1>
        <Link className="inline-flex items-center gap-1.5 text-xs font-bold text-primary hover:underline mt-3" href="/sessions">
          <span className="material-symbols-outlined text-base">arrow_back</span>
          {labels.back}
        </Link>
      </section>

      <article className="p-5 sm:p-6 rounded-2xl bg-surface-container border border-outline-variant/20 space-y-4">
        <p className="text-sm text-on-surface-variant leading-relaxed">
          {session.description || labels.noDescription}
        </p>
        <dl>
          <DetailRow label={labels.when}>{session.scheduledAt}</DetailRow>
          <DetailRow label={labels.duration}>
            {labels.durationValue.replace("{minutes}", String(session.durationMinutes))}
          </DetailRow>
          <DetailRow label={labels.location}>{session.location}</DetailRow>
          <DetailRow label={labels.host}>{hostName ?? labels.hostFallback}</DetailRow>
          <DetailRow label={labels.goingLabel}>
            {labels.going.replace("{count}", String(session.goingCount))}
          </DetailRow>
          {item ? (
            <DetailRow label={labels.on}>
              <Link className="text-primary hover:underline font-semibold" href={`/content/${item.id}`}>
                {item.title}
              </Link>
            </DetailRow>
          ) : null}
        </dl>
      </article>

      {signedIn ? (
        <SessionRsvpControl
          initialRsvp={session.callerRsvp}
          labels={labels.rsvp}
          sessionId={session.id}
          status={session.status}
        />
      ) : (
        <div
          className="p-4 rounded-2xl bg-surface-container border border-outline-variant/20 text-sm text-on-surface-variant flex flex-wrap items-center gap-3"
          role="status"
        >
          <span>{labels.signInToRsvp}</span>
          <Link
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-br from-primary-container to-primary text-on-primary-container text-xs font-bold"
            href={`/auth?next=${encodeURIComponent(`/sessions/${session.id}`)}`}
          >
            <span className="material-symbols-outlined text-base">login</span>
            {labels.signInToRsvpCta}
          </Link>
        </div>
      )}
    </div>
  );
}
