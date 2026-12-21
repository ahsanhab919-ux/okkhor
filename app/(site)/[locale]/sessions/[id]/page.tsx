import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";

import { getPublishedItemsByIds } from "@/src/modules/content/application/content-service";
import {
  SessionDetailScreen,
  type SessionDetailLabels,
} from "@/src/modules/experience/ui/consumer/sessions/session-detail-screen";
import { t, type Locale } from "@/src/modules/experience/i18n";
import { getPublicProfile } from "@/src/modules/identity/application/auth-service";
import { getSessionDetail } from "@/src/modules/sessions/application/session-service";
import { SessionError } from "@/src/modules/sessions/domain/session-errors";
import type { SessionActor } from "@/src/modules/sessions/domain/session-types";

import { getLocaleFromParams } from "../../../../i18n";
import { getSessionsViewer } from "../../../../sessions-session";
import { ConsumerShellServer } from "../../../../consumer-shell-server";

export const dynamic = "force-dynamic";

type SessionPageProps = {
  params: Promise<{ id: string; locale: string }>;
};

/**
 * `getSessionDetail` is read by both the page and `generateMetadata` in one request; React's `cache`
 * dedupes the lookup so the session page still performs a single read.
 */
const loadSessionDetail = cache(getSessionDetail);

/**
 * The anonymous viewer. Any authenticated member's session supplies `claims`; a visitor who cannot
 * match a stored RSVP has no audience to assert, so an empty member claim set is the honest shape.
 */
const ANONYMOUS_SESSION_ACTOR: SessionActor = {
  id: "",
  roles: [],
  claims: { sub: "", sessionId: "", emailVerified: false, aud: "member", roles: [], type: "access" },
};

export async function generateMetadata({ params }: SessionPageProps): Promise<Metadata> {
  const { id } = await params;

  try {
    // The session detail resolves for an anonymous actor too, so the title is public.
    const session = await loadSessionDetail(ANONYMOUS_SESSION_ACTOR, id);
    return {
      title: `${session.title} · Okkhor`,
      description: session.description,
    };
  } catch {
    return { title: "Session · Okkhor" };
  }
}

/** Resolves the session-detail copy (hero, config rows, RSVP island) for the active locale. */
function buildLabels(locale: Locale): SessionDetailLabels {
  return {
    statusScheduled: t(locale, "library.session.status.scheduled"),
    statusCancelled: t(locale, "library.session.status.cancelled"),
    scheduledAt: t(locale, "library.session.scheduledAt"),
    back: t(locale, "library.session.back"),
    noDescription: t(locale, "library.session.noDescription"),
    when: t(locale, "library.session.when"),
    duration: t(locale, "library.session.duration"),
    durationValue: t(locale, "library.session.durationValue"),
    location: t(locale, "library.session.location"),
    host: t(locale, "library.session.host"),
    hostFallback: t(locale, "library.session.hostFallback"),
    goingLabel: t(locale, "library.session.going"),
    going: t(locale, "library.session.going.other"),
    on: t(locale, "library.session.on"),
    signInToRsvp: t(locale, "library.session.signInToRsvp"),
    signInToRsvpCta: t(locale, "library.session.signInToRsvpCta"),
    rsvp: {
      cancelled: t(locale, "library.sessionActions.cancelled"),
      going: t(locale, "library.sessionActions.going"),
      notGoing: t(locale, "library.sessionActions.notGoing"),
      error: t(locale, "library.sessionActions.error"),
    },
  };
}

/**
 * The `okhor-new` session detail (`ADR-010` rollout step 6). Stitch has no dedicated session screen,
 * so this carries the community thread language — a bordered lead block with its meta pills — rather
 * than inventing a separate system. The detail read returns a going **count** and the caller's own
 * RSVP, never another member's identity and never the not-going list
 * (`journal-club-sessions-slice.md` §7, §12). An unknown id resolves `notFound()`, which lands on the
 * `(okhor)` group's not-found surface.
 */
export default async function SessionPage({ params }: SessionPageProps) {
  const locale = await getLocaleFromParams(params);
  const { id } = await params;
  const viewer = await getSessionsViewer();
  // An anonymous visitor can never match a stored RSVP, so an empty id resolves no `callerRsvp`.
  const actor = viewer?.actor ?? ANONYMOUS_SESSION_ACTOR;

  const session = await loadSessionDetail(actor, id).catch((error: unknown) => {
    if (error instanceof SessionError && error.code === "SESSION_NOT_FOUND") {
      notFound();
    }

    throw error;
  });

  const [item] = await getPublishedItemsByIds([session.researchItemId]);
  const host = await getPublicProfile(session.hostId);

  return (
    <ConsumerShellServer locale={locale}>
      <SessionDetailScreen
        hostName={host?.displayName}
        item={item ? { id: item.id, title: item.title } : undefined}
        labels={buildLabels(locale)}
        session={{
          id: session.id,
          title: session.title,
          description: session.description,
          scheduledAt: session.scheduledAt,
          durationMinutes: session.durationMinutes,
          location: session.location,
          status: session.status,
          goingCount: session.goingCount,
          callerRsvp: session.callerRsvp,
        }}
        signedIn={Boolean(viewer)}
      />
    </ConsumerShellServer>
  );
}
