import { notFound } from "next/navigation";

import { getPublishedItemsByIds } from "@/src/modules/content/application/content-service";
import {
  SessionDetailScreen,
  type SessionDetailLabels,
} from "@/src/modules/experience/ui/consumer";
import { t, type Locale } from "@/src/modules/experience/i18n";
import { getPublicProfile } from "@/src/modules/identity/application/auth-service";
import { getSessionDetail } from "@/src/modules/sessions/application/session-service";
import { SessionError } from "@/src/modules/sessions/domain/session-errors";

import { getLocale } from "../../../i18n";
import { getSessionsViewer } from "../../../sessions-session";
import { ConsumerShellServer } from "../../consumer-shell-server";

export const dynamic = "force-dynamic";

type SessionPageProps = {
  params: Promise<{ id: string }>;
};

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

  return (
    <ConsumerShellServer>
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
