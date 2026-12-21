"use client";

import { useState } from "react";

import { HeroFrame } from "../consumer/primitives";
import { useScholarOsChrome } from "../scholar-os/scholar-os-chrome";

export type AdminAnnouncementRow = {
  id: string;
  title: string;
  body: string;
  segment: string;
  channel: string;
  status: string;
  createdAt: string;
};

export function AdminCommunicationsConsoleScreen({
  initialAnnouncements,
}: {
  initialAnnouncements: AdminAnnouncementRow[];
}) {
  const { showToast } = useScholarOsChrome();
  const [announcements, setAnnouncements] = useState(initialAnnouncements);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [segment, setSegment] = useState<"all" | "scholars">("all");
  const [channel, setChannel] = useState<"in_app" | "email">("in_app");
  const [creating, setCreating] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  async function handleCreate(event: React.FormEvent) {
    event.preventDefault();
    if (!title.trim() || !body.trim()) {
      showToast("Enter both announcement title and message body.", "warning");
      return;
    }

    setCreating(true);
    try {
      const response = await fetch("/api/communications", {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ title: title.trim(), body: body.trim(), segment, channel }),
      });

      const payload = (await response.json().catch(() => ({}))) as {
        announcement?: AdminAnnouncementRow;
        error?: { message?: string };
      };

      if (!response.ok) {
        showToast(payload.error?.message || "Could not create announcement draft.", "warning");
        return;
      }

      if (payload.announcement) {
        setAnnouncements((prev) => [payload.announcement!, ...prev]);
      }
      setTitle("");
      setBody("");
      showToast("Announcement draft created.", "success");
    } catch {
      showToast("Network error while creating announcement.", "warning");
    } finally {
      setCreating(false);
    }
  }

  async function publish(row: AdminAnnouncementRow) {
    if (busyId === row.id) {
      return;
    }

    setBusyId(row.id);
    try {
      const response = await fetch("/api/communications", {
        method: "PATCH",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id: row.id, status: "published" }),
      });

      const payload = (await response.json().catch(() => ({}))) as {
        error?: { message?: string };
      };

      if (!response.ok) {
        showToast(payload.error?.message || "Could not publish announcement.", "warning");
        return;
      }

      setAnnouncements((prev) =>
        prev.map((item) => (item.id === row.id ? { ...item, status: "published" } : item)),
      );
      showToast(`Broadcast "${row.title}" published.`, "success");
    } catch {
      showToast("Network error while publishing broadcast.", "warning");
    } finally {
      setBusyId(null);
    }
  }

  async function removeAnnouncement(row: AdminAnnouncementRow) {
    if (!window.confirm(`Delete announcement "${row.title}"?`)) return;
    setBusyId(row.id);
    try {
      const response = await fetch(`/api/communications?id=${encodeURIComponent(row.id)}`, {
        method: "DELETE",
        credentials: "include",
      });
      if (!response.ok) {
        showToast("Could not delete announcement.", "warning");
        return;
      }
      setAnnouncements((prev) => prev.filter((item) => item.id !== row.id));
      showToast("Announcement deleted.", "success");
    } catch {
      showToast("Network error while deleting announcement.", "warning");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <>
      <HeroFrame
        className="mb-6"
        eyebrow="Broadcast Center"
        title="Platform Communications"
        lead="Draft and publish announcements to all members or scholars over in-app inbox and email channels."
      />

      <form
        onSubmit={(event) => void handleCreate(event)}
        className="p-5 rounded-2xl bg-surface-container border border-outline-variant/20 mb-6 space-y-3"
      >
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <input
            type="text"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="Announcement subject…"
            className="md:col-span-6 bg-surface-container-low border border-outline-variant/25 rounded-xl px-3.5 py-2 text-sm text-on-surface placeholder:text-outline focus:outline-none focus:border-primary"
          />
          <select
            value={segment}
            onChange={(event) => setSegment(event.target.value as "all" | "scholars")}
            aria-label="Audience segment"
            className="md:col-span-3 bg-surface-container-low border border-outline-variant/25 rounded-xl px-3 py-2 text-xs font-semibold text-on-surface"
          >
            <option value="all">All Members</option>
            <option value="scholars">Scholars Only</option>
          </select>
          <select
            value={channel}
            onChange={(event) => setChannel(event.target.value as "in_app" | "email")}
            aria-label="Delivery channel"
            className="md:col-span-3 bg-surface-container-low border border-outline-variant/25 rounded-xl px-3 py-2 text-xs font-semibold text-on-surface"
          >
            <option value="in_app">In-App Inbox</option>
            <option value="email">Email</option>
          </select>
        </div>

        <textarea
          rows={3}
          value={body}
          onChange={(event) => setBody(event.target.value)}
          placeholder="Write broadcast body…"
          className="w-full bg-surface-container-low border border-outline-variant/25 rounded-xl p-3 text-sm text-on-surface placeholder:text-outline focus:outline-none focus:border-primary"
        />

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={creating}
            className="px-4 py-2 rounded-xl bg-gradient-to-br from-primary-container to-primary text-on-primary-container text-xs font-bold disabled:opacity-50"
          >
            {creating ? "Saving…" : "Save Broadcast Draft"}
          </button>
        </div>
      </form>

      <section className="space-y-3">
        {announcements.length === 0 ? (
          <div className="p-8 rounded-2xl bg-surface-container border border-outline-variant/20 text-center text-sm text-on-surface-variant">
            No announcements recorded yet.
          </div>
        ) : (
          announcements.map((row) => (
            <article
              key={row.id}
              className="p-5 rounded-2xl bg-surface-container border border-outline-variant/20 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-headline font-bold text-base text-on-surface">
                    {row.title}
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-primary/15 text-primary text-[10px] font-bold uppercase">
                    {row.status}
                  </span>
                  <span className="text-[11px] text-on-surface-variant">
                    {row.segment} · {row.channel}
                  </span>
                </div>
                <p className="text-xs text-on-surface-variant mt-1.5">{row.body}</p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {row.status === "draft" && (
                  <button
                    type="button"
                    disabled={busyId === row.id}
                    onClick={() => void publish(row)}
                    className="px-3.5 py-2 rounded-xl bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 text-xs font-bold hover:bg-emerald-500/25 disabled:opacity-50"
                  >
                    {busyId === row.id ? "Publishing…" : "Publish Now"}
                  </button>
                )}
                <button
                  type="button"
                  disabled={busyId === row.id}
                  onClick={() => void removeAnnouncement(row)}
                  className="px-3 py-2 rounded-xl bg-error/15 text-error text-xs font-bold hover:bg-error/25 disabled:opacity-50"
                >
                  Delete
                </button>
              </div>
            </article>
          ))
        )}
      </section>
    </>
  );
}
