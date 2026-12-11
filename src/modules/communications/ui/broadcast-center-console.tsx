"use client";

import { useRouter } from "next/navigation";
import React, { useState } from "react";

import {
  ANNOUNCEMENT_CHANNELS,
  ANNOUNCEMENT_SEGMENTS,
  type Announcement,
  type AnnouncementChannel,
  type AnnouncementSegment,
} from "@/src/modules/communications/domain/announcement-types";
import type { Locale } from "@/src/modules/platform/domain/locale";
import {
  announcementStatusLabel,
  channelLabel,
  segmentLabel,
} from "@/src/modules/communications/ui/announcement-format";

type StatusTone = "neutral" | "success" | "error";

/** The live recipient count for each target segment, computed by the server page. */
export type SegmentReach = Record<AnnouncementSegment, number>;

/** The resolved copy the broadcast center renders. Built by the server page. */
export type BroadcastCenterConsoleLabels = {
  statusReady: string;
  errorSave: string;
  saved: string;
  errorUpdate: string;
  published: string;
  reopened: string;
  fieldTitle: string;
  titlePlaceholder: string;
  fieldBody: string;
  bodyPlaceholder: string;
  fieldSegment: string;
  fieldChannel: string;
  saving: string;
  saveDraft: string;
  reachPrefix: string;
  reachSuffix: string;
  historyAria: string;
  historyTitle: string;
  empty: string;
  colAnnouncement: string;
  colAudience: string;
  colChannel: string;
  colStatus: string;
  colReach: string;
  colCreated: string;
  colActions: string;
  reopen: string;
  publish: string;
};

/** The English fallback, so the console still renders for consumers that pass no `labels`. */
const DEFAULT_LABELS: BroadcastCenterConsoleLabels = {
  statusReady: "Compose an announcement, then publish it to reach its segment.",
  errorSave: "Could not save the announcement.",
  saved: "Announcement saved as a draft.",
  errorUpdate: "Could not update the announcement.",
  published: "Published {title} to {segment}.",
  reopened: "Reopened {title} as a draft.",
  fieldTitle: "Announcement title",
  titlePlaceholder: "Journal club schedule for December",
  fieldBody: "Message",
  bodyPlaceholder: "Write the announcement members will receive.",
  fieldSegment: "Target segment",
  fieldChannel: "Delivery channel",
  saving: "Saving...",
  saveDraft: "Save draft",
  reachPrefix: "Reaches",
  reachSuffix: ". A new announcement is saved as a draft and sends nothing until published.",
  historyAria: "Communication history",
  historyTitle: "Communication history",
  empty: "No announcements yet. Compose the first one above.",
  colAnnouncement: "Announcement",
  colAudience: "Audience",
  colChannel: "Channel",
  colStatus: "Status",
  colReach: "Reach",
  colCreated: "Created",
  colActions: "Actions",
  reopen: "Reopen",
  publish: "Publish",
};

/**
 * The `/admin/communications` console, aligned to the Stitch "Broadcast Center" screen: a composer
 * (title, message, target segment, delivery channel) over a communication history table, each row
 * with a publish/reopen control. It is a `"use client"` leaf holding the form's local state and
 * posting to `POST`/`PATCH /api/communications`; the server page renders it with the announcements
 * and the live per-segment reach it read (`broadcast-center-slice.md` §3, §4, §7). Scheduling, rich
 * text, and open analytics are omitted rather than faked (`ADR-001`).
 *
 * `labels` is optional: the `/admin` consumer resolves the catalog server-side, but the console keeps
 * an English fallback so it stays self-contained where no copy is passed (`ADR-002`).
 */
export function BroadcastCenterConsole({
  announcements,
  reach,
  labels = DEFAULT_LABELS,
  locale = "en",
}: {
  announcements: Announcement[];
  reach: SegmentReach;
  labels?: BroadcastCenterConsoleLabels;
  locale?: Locale;
}) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [segment, setSegment] = useState<AnnouncementSegment>("all");
  const [channel, setChannel] = useState<AnnouncementChannel>("in_app");
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | undefined>(undefined);
  const [statusTone, setStatusTone] = useState<StatusTone>("neutral");
  const [statusMessage, setStatusMessage] = useState(labels.statusReady);

  async function handleCompose(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);

    try {
      const response = await fetch("/api/communications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ title, body, segment, channel }),
      });

      if (!response.ok) {
        const payload = (await response.json()) as { error?: { message?: string } };
        throw new Error(payload.error?.message || labels.errorSave);
      }

      setStatusTone("success");
      setStatusMessage(labels.saved);
      setTitle("");
      setBody("");
      router.refresh();
    } catch (error) {
      setStatusTone("error");
      setStatusMessage(error instanceof Error ? error.message : labels.errorSave);
    } finally {
      setSaving(false);
    }
  }

  async function handleTransition(announcement: Announcement) {
    const next = announcement.status === "published" ? "draft" : "published";
    setBusyId(announcement.id);

    try {
      const response = await fetch("/api/communications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ id: announcement.id, status: next }),
      });

      if (!response.ok) {
        const payload = (await response.json()) as { error?: { message?: string } };
        throw new Error(payload.error?.message || labels.errorUpdate);
      }

      setStatusTone("success");
      setStatusMessage(
        next === "published"
          ? labels.published
              .replace("{title}", announcement.title)
              .replace("{segment}", segmentLabel(announcement.segment, locale).toLowerCase())
          : labels.reopened.replace("{title}", announcement.title),
      );
      router.refresh();
    } catch (error) {
      setStatusTone("error");
      setStatusMessage(error instanceof Error ? error.message : labels.errorUpdate);
    } finally {
      setBusyId(undefined);
    }
  }

  return (
    <div className="broadcast-console">
      <form className="broadcast-form" onSubmit={handleCompose}>
        <label className="broadcast-form__field broadcast-form__field--wide">
          <span className="broadcast-form__label">{labels.fieldTitle}</span>
          <input
            name="announcement-title"
            onChange={(event) => setTitle(event.target.value)}
            placeholder={labels.titlePlaceholder}
            value={title}
          />
        </label>

        <label className="broadcast-form__field broadcast-form__field--wide">
          <span className="broadcast-form__label">{labels.fieldBody}</span>
          <textarea
            name="announcement-body"
            onChange={(event) => setBody(event.target.value)}
            placeholder={labels.bodyPlaceholder}
            rows={5}
            value={body}
          />
        </label>

        <label className="broadcast-form__field">
          <span className="broadcast-form__label">{labels.fieldSegment}</span>
          <select
            name="announcement-segment"
            onChange={(event) => setSegment(event.target.value as AnnouncementSegment)}
            value={segment}
          >
            {ANNOUNCEMENT_SEGMENTS.map((option) => (
              <option key={option} value={option}>
                {segmentLabel(option, locale)}
              </option>
            ))}
          </select>
        </label>

        <label className="broadcast-form__field">
          <span className="broadcast-form__label">{labels.fieldChannel}</span>
          <select
            name="announcement-channel"
            onChange={(event) => setChannel(event.target.value as AnnouncementChannel)}
            value={channel}
          >
            {ANNOUNCEMENT_CHANNELS.map((option) => (
              <option key={option} value={option}>
                {channelLabel(option, locale)}
              </option>
            ))}
          </select>
        </label>

        <div className="broadcast-form__actions">
          <button className="button button--primary" disabled={saving} type="submit">
            {saving ? labels.saving : labels.saveDraft}
          </button>
          <span className="broadcast-form__note">
            {labels.reachPrefix} <strong>{reach[segment]}</strong>{" "}
            {segmentLabel(segment, locale).toLowerCase()}
            {labels.reachSuffix}
          </span>
        </div>
      </form>

      <p
        className={`auth-status auth-status--${statusTone}`}
        role={statusTone === "error" ? "alert" : "status"}
      >
        {statusMessage}
      </p>

      <section aria-label={labels.historyAria} className="broadcast-history">
        <h2 className="topic-section__heading">{labels.historyTitle}</h2>
        {announcements.length === 0 ? (
          <p className="broadcast-empty">{labels.empty}</p>
        ) : (
          <div className="roster-scroll">
            <table className="roster-table">
              <thead>
                <tr>
                  <th scope="col">{labels.colAnnouncement}</th>
                  <th scope="col">{labels.colAudience}</th>
                  <th scope="col">{labels.colChannel}</th>
                  <th scope="col">{labels.colStatus}</th>
                  <th scope="col">{labels.colReach}</th>
                  <th scope="col">{labels.colCreated}</th>
                  <th scope="col" className="roster-table__actions">
                    {labels.colActions}
                  </th>
                </tr>
              </thead>
              <tbody>
                {announcements.map((announcement) => {
                  const published = announcement.status === "published";
                  const actionLabel = published ? labels.reopen : labels.publish;

                  return (
                    <tr key={announcement.id}>
                      <td>
                        <span className="roster-table__name">{announcement.title}</span>
                      </td>
                      <td className="roster-table__muted">{segmentLabel(announcement.segment, locale)}</td>
                      <td className="roster-table__muted">{channelLabel(announcement.channel, locale)}</td>
                      <td>
                        <span className={published ? "chip chip--accent" : "chip chip--outline"}>
                          {announcementStatusLabel(announcement.status, locale)}
                        </span>
                      </td>
                      <td className="roster-table__muted">{reach[announcement.segment]}</td>
                      <td className="roster-table__muted">{announcement.createdAt.slice(0, 10)}</td>
                      <td className="roster-table__actions">
                        <button
                          aria-label={`${actionLabel} ${announcement.title}`}
                          className="button button--ghost"
                          disabled={busyId === announcement.id}
                          onClick={() => handleTransition(announcement)}
                          type="button"
                        >
                          {actionLabel}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
