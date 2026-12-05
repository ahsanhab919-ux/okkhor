import type { Metadata } from "next";
import Link from "next/link";
import React from "react";

import { listAnnouncements } from "@/src/modules/communications/application/announcement-service";
import { canManageCommunications } from "@/src/modules/communications/domain/announcement-authorization";
import {
  BroadcastCenterConsole,
  type SegmentReach,
} from "@/src/modules/communications/ui/broadcast-center-console";
import { listMemberRecipients, listScholarRecipients } from "@/src/modules/identity/application/auth-service";
import { WorkspaceShell } from "@/app/workspace-shell";
import type { NotificationType } from "@/src/modules/notifications/domain/notification-types";
import {
  resolveNotificationChannelDriver,
  resolveNotificationChannelKinds,
  type NotificationChannelDriver,
  type NotificationChannelKind,
} from "@/src/modules/platform/domain/notification-channel-config";

import { getCommunityViewer } from "../../community-session";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Communications | Okkhor",
  description: "The Broadcast Center: compose announcements, publish them, and read the delivery channels.",
};

const DRIVER_LABELS: Record<NotificationChannelDriver, string> = {
  auto: "Auto",
  log: "Log (server console)",
  sms: "SMS",
  email: "Email",
  "sms+email": "SMS and email",
};

const CHANNEL_LABELS: Record<NotificationChannelKind, string> = {
  log: "Log",
  sms: "SMS",
  email: "Email",
};

/** The resolved channels as a readable list — "None" when a send would reach no channel. */
function formatChannels(kinds: NotificationChannelKind[]): string {
  return kinds.length === 0 ? "None" : kinds.map((kind) => CHANNEL_LABELS[kind]).join(", ");
}

/**
 * Every outcome the platform produces, keyed by the `NotificationType` it records — so a new type
 * is a compile error here until it is described. Each row is the member-facing outcome, never a copy
 * of moderator- or reporter-only data (`notifications-slice.md` §5, §7).
 */
const OUTCOMES: Record<NotificationType, { label: string; description: string }> = {
  content_hidden: {
    label: "Content hidden",
    description: "A member's thread or reply was hidden by a moderator.",
  },
  report_resolved: {
    label: "Report resolved",
    description: "A report a member filed was resolved.",
  },
  report_dismissed: {
    label: "Report dismissed",
    description: "A report a member filed was dismissed.",
  },
  reply_posted: {
    label: "New reply",
    description: "A new reply was posted in a thread the member is part of.",
  },
  content_approved: {
    label: "Submission approved",
    description: "A research item a member submitted was approved and published.",
  },
  content_changes_requested: {
    label: "Changes requested",
    description: "A reviewer requested changes to a research item a member submitted.",
  },
  verification_approved: {
    label: "Verification approved",
    description: "A member's scholar verification was approved.",
  },
  verification_rejected: {
    label: "Verification rejected",
    description: "A member's scholar verification was rejected.",
  },
  session_confirmed: {
    label: "Session confirmed",
    description: "A member's RSVP to a journal-club session is confirmed.",
  },
  session_updated: {
    label: "Session rescheduled",
    description: "A journal-club session a member is going to was rescheduled.",
  },
  session_cancelled: {
    label: "Session cancelled",
    description: "A journal-club session a member is going to was cancelled.",
  },
  announcement: {
    label: "Announcement",
    description: "An administrator published an announcement to a segment the member belongs to.",
  },
  weekly_roundup: {
    label: "Weekly roundup",
    description: "A member who opted in received their weekly digest of the week's activity.",
  },
  security_new_device: {
    label: "New device sign-in",
    description: "A member's account was accessed from a new device.",
  },
  security_password_changed: {
    label: "Password changed",
    description: "A member changed their password.",
  },
  security_reset_requested: {
    label: "Password reset requested",
    description: "A password reset was requested for a member's account.",
  },
  membership_activated: {
    label: "Membership activated",
    description: "A member's payment was confirmed and access was granted.",
  },
  membership_expiring: {
    label: "Membership expiring",
    description: "A member's access is about to expire.",
  },
};

/**
 * The `/admin/communications` surface — the Broadcast Center, aligned to the Stitch "Telecommunication
 * - Okkhor Archive" screen. An administrator composes an announcement (title, message, target
 * segment, delivery channel) and the platform **really delivers** one `announcement` notification per
 * recipient when it is published, through the `notifications` module. Scheduling, open/delivery
 * analytics, rich text, and the unbacked segments have no backing and are omitted (`ADR-001`); the
 * reach figures are live recipient counts, never invented.
 */
export default async function AdminCommunicationsPage() {
  const viewer = await getCommunityViewer();

  if (!viewer || !canManageCommunications(viewer.user.roles)) {
    return (
      <WorkspaceShell eyebrow="ADMINISTRATION" title="Communications">
        <section className="content-band" role="alert">
          <div className="section-heading">
            <div>
              <p className="eyebrow eyebrow--blue">Restricted</p>
              <h2>Administrator access required</h2>
            </div>
            <p>
              {viewer
                ? "Only administrators can open the Broadcast Center."
                : "Sign in with an administrator account to open the Broadcast Center."}
            </p>
          </div>
        </section>
      </WorkspaceShell>
    );
  }

  const [announcements, members, scholars] = await Promise.all([
    listAnnouncements(viewer.actor),
    listMemberRecipients(viewer.actor),
    listScholarRecipients(viewer.actor),
  ]);

  const reach: SegmentReach = { all: members.length, scholars: scholars.length };
  const published = announcements.filter((announcement) => announcement.status === "published").length;
  const kinds = resolveNotificationChannelKinds();

  const delivery = [
    { label: "Driver", value: DRIVER_LABELS[resolveNotificationChannelDriver()] },
    { label: "Resolved channels", value: formatChannels(kinds) },
    { label: "Channel count", value: String(kinds.length) },
    { label: "SMS gateway", value: process.env.NOTIFICATION_SMS_WEBHOOK_URL ? "Configured" : "Not set" },
    { label: "Email gateway", value: process.env.NOTIFICATION_EMAIL_WEBHOOK_URL ? "Configured" : "Not set" },
  ];

  const outcomes = Object.values(OUTCOMES);

  return (
    <WorkspaceShell eyebrow="ADMINISTRATION" title="Communications">
      <section className="content-band">
        <header className="page-hero">
          <div>
            <p className="eyebrow eyebrow--blue">Administration</p>
            <h1 className="page-hero__title">Broadcast Center</h1>
            <p className="page-hero__lead">
              Compose an announcement, save it as a draft, and publish it to deliver one notification to
              every member of its segment. Every figure is counted from the member records.
            </p>
          </div>
          <div className="page-hero__actions">
            <span className="page-hero__count">
              <strong>{reach.all}</strong>
              <span>All members</span>
            </span>
            <span className="page-hero__count">
              <strong>{reach.scholars}</strong>
              <span>Scholars</span>
            </span>
            <span className="page-hero__count">
              <strong>{published}</strong>
              <span>Published</span>
            </span>
            <Link className="inline-link" href="/admin">
              Console
            </Link>
          </div>
        </header>

        <BroadcastCenterConsole announcements={announcements} reach={reach} />

        <div className="config-grid">
          <section className="config-panel" aria-label="Delivery channels">
            <h3 className="config-panel__title">Delivery channels</h3>
            <dl className="config-list">
              {delivery.map((entry) => (
                <div key={entry.label} className="config-row">
                  <dt>{entry.label}</dt>
                  <dd>{entry.value}</dd>
                </div>
              ))}
            </dl>
            <p className="config-panel__hint">
              The channels a send would use, resolved from the notification configuration.
            </p>
          </section>

          <section className="config-panel" aria-label="Member outcomes">
            <h3 className="config-panel__title">Member outcomes</h3>
            <ul className="outcome-list">
              {outcomes.map((outcome) => (
                <li key={outcome.label} className="outcome-item">
                  <span className="outcome-item__label">{outcome.label}</span>
                  <span className="outcome-item__desc">{outcome.description}</span>
                </li>
              ))}
            </ul>
            <p className="config-panel__hint">
              The notifications the platform sends members. Each is recorded in the recipient&apos;s inbox
              and, when a contact point is on file, delivered through the channels above.
            </p>
          </section>
        </div>

        <p className="config-note">
          Scheduling, open/delivery analytics, and rich-text formatting are not backed by the platform
          and are omitted rather than simulated; the segments offered are the two the platform can
          define. Publishing is real — it delivers one notification per recipient of the segment.
        </p>
      </section>
    </WorkspaceShell>
  );
}
