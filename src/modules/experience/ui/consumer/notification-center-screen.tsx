"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

/** The recency bucket a notification is rendered under, resolved server-side from `createdAt`. */
export type ConsumerInboxGroup = "today" | "earlierThisWeek" | "archiveUpdates";

/** One row of the inbox, already reduced to plain strings by the server page (`ADR-002`). */
export type ConsumerInboxItem = {
  id: string;
  title: string;
  body: string;
  /** The in-app destination the notification points at — the stored `href`. */
  href: string;
  read: boolean;
  /** Pre-formatted in the active locale, so the island formats nothing itself. */
  timestamp: string;
  icon: string;
  accent: "primary" | "tertiary";
  group: ConsumerInboxGroup;
};

/** The screen's localized copy, resolved server-side so the catalog never crosses the boundary. */
export type ConsumerInboxLabels = {
  title: string;
  /** Either the unread count or "all caught up" — chosen server-side. */
  status: string;
  markAllRead: string;
  marking: string;
  error: string;
  unreadDot: string;
  groupToday: string;
  groupEarlierThisWeek: string;
  groupArchiveUpdates: string;
  emptyTitle: string;
  emptyLead: string;
};

const GROUP_ORDER: ConsumerInboxGroup[] = ["today", "earlierThisWeek", "archiveUpdates"];

function groupLabel(labels: ConsumerInboxLabels, group: ConsumerInboxGroup): string {
  if (group === "today") {
    return labels.groupToday;
  }

  return group === "earlierThisWeek" ? labels.groupEarlierThisWeek : labels.groupArchiveUpdates;
}

/**
 * The `okhor-new` Notification Center feed (`ADR-010` rollout step 5). The shell, header, sidebar and
 * mobile nav are supplied by `OkkhorConsumerShell`; this island owns only the grouped feed and its two
 * writes — a card click marks that notification read before following its `href`, and the header's
 * "Mark all as read" action marks the whole inbox (`notifications-slice.md` §7).
 */
export function NotificationCenterScreen({
  items,
  labels,
}: {
  items: ConsumerInboxItem[];
  labels: ConsumerInboxLabels;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  const unreadCount = items.filter((item) => !item.read).length;

  async function post(url: string) {
    const response = await fetch(url, { method: "POST", credentials: "include" });

    if (!response.ok) {
      throw new Error(labels.error);
    }
  }

  async function markAllRead() {
    if (pending) {
      return;
    }

    setPending(true);
    setErrorMessage("");

    try {
      await post("/api/notifications/read-all");
      router.refresh();
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : labels.error);
    } finally {
      setPending(false);
    }
  }

  async function openItem(item: ConsumerInboxItem) {
    if (!item.read) {
      // Best-effort: the notification is still followed when the write fails, so a transport
      // failure never traps the member on the inbox.
      await post(`/api/notifications/${item.id}/read`).catch(() => undefined);
    }

    router.push(item.href);
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <span className="text-xs font-bold uppercase tracking-[0.2em] text-tertiary">
            {labels.status}
          </span>
          <h1 className="text-3xl font-extrabold font-headline mt-1">{labels.title}</h1>
        </div>
        <button
          type="button"
          onClick={markAllRead}
          disabled={unreadCount === 0 || pending}
          className="px-4 py-2 rounded-xl bg-surface-container-high border border-outline-variant/35 text-xs font-bold hover:bg-surface-container-highest disabled:opacity-50 self-start sm:self-auto"
        >
          {pending ? labels.marking : labels.markAllRead}
        </button>
      </div>

      {errorMessage ? (
        <p role="alert" className="text-xs text-error">
          {errorMessage}
        </p>
      ) : null}

      {items.length === 0 ? (
        <div className="p-10 rounded-2xl bg-surface-container border border-outline-variant/25 text-center space-y-3">
          <span className="material-symbols-outlined text-4xl text-primary/70">
            notifications_off
          </span>
          <h2 className="font-headline font-bold text-base text-on-surface">{labels.emptyTitle}</h2>
          <p className="text-xs text-on-surface-variant max-w-md mx-auto">{labels.emptyLead}</p>
        </div>
      ) : (
        <div className="space-y-8">
          {GROUP_ORDER.map((group) => {
            const groupItems = items.filter((item) => item.group === group);

            if (groupItems.length === 0) {
              return null;
            }

            return (
              <section key={group} className="space-y-3">
                <h2 className="text-xs font-bold uppercase tracking-widest text-outline">
                  {groupLabel(labels, group)}
                </h2>
                <div className="space-y-2.5">
                  {groupItems.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => void openItem(item)}
                      className={`w-full text-left cursor-pointer p-4 sm:p-5 rounded-2xl border transition-all flex items-start gap-4 ${
                        item.read
                          ? "bg-surface-container border-outline-variant/25 hover:border-outline"
                          : "bg-surface-container-high border-l-4 border-l-primary border-outline-variant/35 hover:border-primary/60"
                      }`}
                    >
                      <span
                        className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                          item.accent === "tertiary"
                            ? "bg-tertiary/15 text-tertiary"
                            : "bg-primary/15 text-primary"
                        }`}
                      >
                        <span className="material-symbols-outlined text-xl">{item.icon}</span>
                      </span>
                      <span className="flex-1 min-w-0 space-y-1 block">
                        <span className="flex items-start justify-between gap-2">
                          <span className="font-headline font-bold text-sm text-on-surface">
                            {item.title}
                          </span>
                          <span className="flex items-center gap-2 shrink-0">
                            <span className="text-[11px] text-outline">{item.timestamp}</span>
                            {!item.read && (
                              <span
                                className="w-2 h-2 rounded-full bg-primary"
                                aria-label={labels.unreadDot}
                              />
                            )}
                          </span>
                        </span>
                        <span className="block text-xs text-on-surface-variant leading-relaxed">
                          {item.body}
                        </span>
                      </span>
                    </button>
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
