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
import {
  announcementStatusLabel,
  channelLabel,
  segmentLabel,
} from "@/src/modules/communications/ui/announcement-format";

type StatusTone = "neutral" | "success" | "error";

/** The live recipient count for each target segment, computed by the server page. */
export type SegmentReach = Record<AnnouncementSegment, number>;

/**
 * The `/admin/communications` console, aligned to the Stitch "Broadcast Center" screen: a composer
 * (title, message, target segment, delivery channel) over a communication history table, each row
 * with a publish/reopen control. It is a `"use client"` leaf holding the form's local state and
 * posting to `POST`/`PATCH /api/communications`; the server page renders it with the announcements
 * and the live per-segment reach it read (`broadcast-center-slice.md` §3, §4, §7). Scheduling, rich
 * text, and open analytics are omitted rather than faked (`ADR-001`).
 */
export function BroadcastCenterConsole({
  announcements,
  reach,
}: {
  announcements: Announcement[];
  reach: SegmentReach;
}) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [segment, setSegment] = useState<AnnouncementSegment>("all");
  const [channel, setChannel] = useState<AnnouncementChannel>("in_app");
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | undefined>(undefined);
  const [statusTone, setStatusTone] = useState<StatusTone>("neutral");
  const [statusMessage, setStatusMessage] = useState(
    "Compose an announcement, then publish it to reach its segment.",
  );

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
        throw new Error(payload.error?.message || "Could not save the announcement.");
      }

      setStatusTone("success");
      setStatusMessage("Announcement saved as a draft.");
      setTitle("");
      setBody("");
      router.refresh();
    } catch (error) {
      setStatusTone("error");
      setStatusMessage(error instanceof Error ? error.message : "Could not save the announcement.");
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
        throw new Error(payload.error?.message || "Could not update the announcement.");
      }

      setStatusTone("success");
      setStatusMessage(
        next === "published"
          ? `Published ${announcement.title} to ${segmentLabel(announcement.segment).toLowerCase()}.`
          : `Reopened ${announcement.title} as a draft.`,
      );
      router.refresh();
    } catch (error) {
      setStatusTone("error");
      setStatusMessage(error instanceof Error ? error.message : "Could not update the announcement.");
    } finally {
      setBusyId(undefined);
    }
  }

  return (
    <div className="broadcast-console">
      <form className="broadcast-form" onSubmit={handleCompose}>
        <label className="broadcast-form__field broadcast-form__field--wide">
          <span className="broadcast-form__label">Announcement title</span>
          <input
            name="announcement-title"
            onChange={(event) => setTitle(event.target.value)}
            placeholder="Journal club schedule for December"
            value={title}
          />
        </label>

        <label className="broadcast-form__field broadcast-form__field--wide">
          <span className="broadcast-form__label">Message</span>
          <textarea
            name="announcement-body"
            onChange={(event) => setBody(event.target.value)}
            placeholder="Write the announcement members will receive."
            rows={5}
            value={body}
          />
        </label>

        <label className="broadcast-form__field">
          <span className="broadcast-form__label">Target segment</span>
          <select
            name="announcement-segment"
            onChange={(event) => setSegment(event.target.value as AnnouncementSegment)}
            value={segment}
          >
            {ANNOUNCEMENT_SEGMENTS.map((option) => (
              <option key={option} value={option}>
                {segmentLabel(option)}
              </option>
            ))}
          </select>
        </label>

        <label className="broadcast-form__field">
          <span className="broadcast-form__label">Delivery channel</span>
          <select
            name="announcement-channel"
            onChange={(event) => setChannel(event.target.value as AnnouncementChannel)}
            value={channel}
          >
            {ANNOUNCEMENT_CHANNELS.map((option) => (
              <option key={option} value={option}>
                {channelLabel(option)}
              </option>
            ))}
          </select>
        </label>

        <div className="broadcast-form__actions">
          <button className="button button--primary" disabled={saving} type="submit">
            {saving ? "Saving..." : "Save draft"}
          </button>
          <span className="broadcast-form__note">
            Reaches <strong>{reach[segment]}</strong> {segmentLabel(segment).toLowerCase()}. A new
            announcement is saved as a draft and sends nothing until published.
          </span>
        </div>
      </form>

      <p
        className={`auth-status auth-status--${statusTone}`}
        role={statusTone === "error" ? "alert" : "status"}
      >
        {statusMessage}
      </p>

      <section aria-label="Communication history" className="broadcast-history">
        <h2 className="topic-section__heading">Communication history</h2>
        {announcements.length === 0 ? (
          <p className="broadcast-empty">No announcements yet. Compose the first one above.</p>
        ) : (
          <div className="roster-scroll">
            <table className="roster-table">
              <thead>
                <tr>
                  <th scope="col">Announcement</th>
                  <th scope="col">Audience</th>
                  <th scope="col">Channel</th>
                  <th scope="col">Status</th>
                  <th scope="col">Reach</th>
                  <th scope="col">Created</th>
                  <th scope="col" className="roster-table__actions">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody>
                {announcements.map((announcement) => {
                  const published = announcement.status === "published";
                  const actionLabel = published ? "Reopen" : "Publish";

                  return (
                    <tr key={announcement.id}>
                      <td>
                        <span className="roster-table__name">{announcement.title}</span>
                      </td>
                      <td className="roster-table__muted">{segmentLabel(announcement.segment)}</td>
                      <td className="roster-table__muted">{channelLabel(announcement.channel)}</td>
                      <td>
                        <span className={published ? "chip chip--accent" : "chip chip--outline"}>
                          {announcementStatusLabel(announcement.status)}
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
