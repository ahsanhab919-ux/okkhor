"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import {
  NOTIFICATION_CATEGORIES,
  type NotificationCategory,
} from "@/src/modules/notifications/domain/notification-types";

import { HeroFrame } from "./primitives";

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
  /** The notification's category, derived server-side from its `type` (`D8`). */
  category: NotificationCategory;
};

/** The keyset position of the last row a page returned — the cursor "Load more" resumes after. */
export type ConsumerInboxCursor = { createdAt: string; id: string };

/** One page of resolved rows plus the cursor for the next one (`null` when the page was short). */
type ConsumerInboxPage = { items: ConsumerInboxItem[]; nextCursor: ConsumerInboxCursor | null };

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
  /** The segmented All/Unread control's two labels and the category chips' "All" label. */
  filterAll: string;
  filterUnread: string;
  /** Shown when a filter matches no rows (the inbox is not itself empty). */
  filterEmpty: string;
  /** The "Load more" page control's two labels, and the per-row dismiss action. */
  loadMore: string;
  loadingMore: string;
  dismiss: string;
  categoryLabels: Record<NotificationCategory, string>;
};

export type ConsumerInboxProps = {
  /** The first page, resolved server-side and handed in as plain strings (`ADR-002`). */
  items: ConsumerInboxItem[];
  labels: ConsumerInboxLabels;
  /** The cursor for "Load more", or `null` when the first page is the whole inbox. */
  cursor: ConsumerInboxCursor | null;
  /** The active locale, so a filtered/"Load more" fetch asks for rows in the same language. */
  locale: string;
};

const GROUP_ORDER: ConsumerInboxGroup[] = ["today", "earlierThisWeek", "archiveUpdates"];

/** The category chips' order — the operator/security-first order the spec fixes (`§5.2`). */
const CATEGORY_ORDER: readonly NotificationCategory[] = NOTIFICATION_CATEGORIES;

function groupLabel(labels: ConsumerInboxLabels, group: ConsumerInboxGroup): string {
  if (group === "today") {
    return labels.groupToday;
  }

  return group === "earlierThisWeek" ? labels.groupEarlierThisWeek : labels.groupArchiveUpdates;
}

/** The query the route expects: the locale, the active filters, and (for paging) the cursor. */
function pageParams(
  locale: string,
  status: "all" | "unread",
  category: NotificationCategory | "all",
  cursor?: ConsumerInboxCursor | null,
): URLSearchParams {
  const params = new URLSearchParams({ locale });

  if (category !== "all") {
    params.set("category", category);
  }

  if (status === "unread") {
    params.set("unread", "true");
  }

  if (cursor) {
    params.set("beforeCreatedAt", cursor.createdAt);
    params.set("beforeId", cursor.id);
  }

  return params;
}

/**
 * The `okhor-new` Notification Center feed (`ADR-010` rollout step 5). The shell, header, sidebar and
 * mobile nav are supplied by `OkkhorConsumerShell`; this island owns the grouped feed, its writes —
 * a card click marks that notification read before following its `href`, the header's "Mark all as
 * read" action marks the whole inbox (`notifications-slice.md` §7), and a per-row dismiss hard-deletes
 * one row optimistically — and its reads: the All/Unread toggle, the category chips, and "Load more"
 * each fetch a fresh page of resolved rows from `/api/notifications` (`notifications-slice.md` §6).
 */
export function NotificationCenterScreen({ items: initialItems, labels, cursor: initialCursor, locale }: ConsumerInboxProps) {
  const router = useRouter();
  const [items, setItems] = useState<ConsumerInboxItem[]>(initialItems);
  const [cursor, setCursor] = useState<ConsumerInboxCursor | null>(initialCursor);
  const [pending, setPending] = useState(false);
  const [filtering, setFiltering] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [dismissingId, setDismissingId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "unread">("all");
  const [categoryFilter, setCategoryFilter] = useState<NotificationCategory | "all">("all");

  const filterActive = statusFilter !== "all" || categoryFilter !== "all";
  const unreadCount = items.filter((item) => !item.read).length;

  // Refresh on focus (`§5.4`): when the tab regains focus, re-fetch the server-rendered feed so a
  // notification produced on another device (also broadcast over `userChannel`) appears without a
  // manual reload.
  useEffect(() => {
    function onFocus() {
      router.refresh();
    }

    window.addEventListener("focus", onFocus);

    return () => window.removeEventListener("focus", onFocus);
  }, [router]);

  async function fetchPage(params: URLSearchParams): Promise<ConsumerInboxPage> {
    const response = await fetch(`/api/notifications?${params.toString()}`, {
      credentials: "include",
    });

    if (!response.ok) {
      throw new Error(labels.error);
    }

    const page = (await response.json()) as {
      items?: ConsumerInboxItem[];
      nextCursor?: ConsumerInboxCursor | null;
    };

    return { items: page.items ?? [], nextCursor: page.nextCursor ?? null };
  }

  /** Re-fetches the first page for a new filter pair, replacing the feed and its cursor. */
  async function applyFilter(status: "all" | "unread", category: NotificationCategory | "all") {
    setFiltering(true);
    setErrorMessage("");

    try {
      const page = await fetchPage(pageParams(locale, status, category));

      setItems(page.items);
      setCursor(page.nextCursor);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : labels.error);
    } finally {
      setFiltering(false);
    }
  }

  function selectStatus(next: "all" | "unread") {
    if (next === statusFilter) {
      return;
    }

    setStatusFilter(next);
    void applyFilter(next, categoryFilter);
  }

  function selectCategory(category: NotificationCategory) {
    const next = categoryFilter === category ? "all" : category;

    setCategoryFilter(next);
    void applyFilter(statusFilter, next);
  }

  async function loadMore() {
    if (!cursor || loadingMore) {
      return;
    }

    setLoadingMore(true);
    setErrorMessage("");

    try {
      const page = await fetchPage(pageParams(locale, statusFilter, categoryFilter, cursor));

      setItems((current) => [...current, ...page.items]);
      setCursor(page.nextCursor);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : labels.error);
    } finally {
      setLoadingMore(false);
    }
  }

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

  async function dismissItem(item: ConsumerInboxItem) {
    if (dismissingId) {
      return;
    }

    const snapshot = items;

    setDismissingId(item.id);
    setErrorMessage("");
    // Optimistic: drop the row now, and restore the exact list if the delete fails.
    setItems((current) => current.filter((row) => row.id !== item.id));

    try {
      const response = await fetch(`/api/notifications/${item.id}`, {
        method: "DELETE",
        credentials: "include",
      });

      if (!response.ok) {
        throw new Error(labels.error);
      }
    } catch (error) {
      setItems(snapshot);
      setErrorMessage(error instanceof Error ? error.message : labels.error);
    } finally {
      setDismissingId(null);
    }
  }

  const chipClass = (active: boolean) =>
    `px-3 py-1.5 rounded-full border text-xs font-bold transition-colors ${
      active
        ? "bg-primary text-on-primary border-primary"
        : "bg-surface-container border-outline-variant/35 text-on-surface-variant hover:border-outline"
    }`;

  const busy = filtering || loadingMore;

  return (
    <div className="space-y-8">
      <HeroFrame
        eyebrow={labels.status}
        title={labels.title}
        actions={
          <button
            type="button"
            onClick={markAllRead}
            disabled={unreadCount === 0 || pending}
            className="px-4 py-2 rounded-xl border border-outline-variant/40 bg-surface-container/60 text-xs font-bold text-on-surface hover:border-primary/60 hover:text-primary disabled:opacity-50"
          >
            {pending ? labels.marking : labels.markAllRead}
          </button>
        }
      />

      {errorMessage ? (
        <p role="alert" className="text-xs text-error">
          {errorMessage}
        </p>
      ) : null}

      {items.length === 0 && !filterActive ? (
        <div className="p-10 rounded-2xl bg-surface-container border border-outline-variant/25 text-center space-y-3">
          <span className="material-symbols-outlined text-4xl text-primary/70">
            notifications_off
          </span>
          <h2 className="font-headline font-bold text-base text-on-surface">{labels.emptyTitle}</h2>
          <p className="text-xs text-on-surface-variant max-w-md mx-auto">{labels.emptyLead}</p>
        </div>
      ) : (
        <div className="space-y-8">
          <div className="space-y-3">
            <div
              role="group"
              aria-label={labels.filterAll}
              className="inline-flex rounded-full border border-outline-variant/35 overflow-hidden"
            >
              <button
                type="button"
                aria-pressed={statusFilter === "all"}
                onClick={() => selectStatus("all")}
                className={`px-4 py-1.5 text-xs font-bold transition-colors ${
                  statusFilter === "all"
                    ? "bg-primary text-on-primary"
                    : "bg-surface-container text-on-surface-variant hover:bg-surface-container-high"
                }`}
              >
                {labels.filterAll}
              </button>
              <button
                type="button"
                aria-pressed={statusFilter === "unread"}
                onClick={() => selectStatus("unread")}
                className={`px-4 py-1.5 text-xs font-bold transition-colors ${
                  statusFilter === "unread"
                    ? "bg-primary text-on-primary"
                    : "bg-surface-container text-on-surface-variant hover:bg-surface-container-high"
                }`}
              >
                {labels.filterUnread}
              </button>
            </div>

            <div className="flex flex-wrap gap-2">
              {CATEGORY_ORDER.map((category) => (
                <button
                  key={category}
                  type="button"
                  aria-pressed={categoryFilter === category}
                  onClick={() => selectCategory(category)}
                  className={chipClass(categoryFilter === category)}
                >
                  {labels.categoryLabels[category]}
                </button>
              ))}
            </div>
          </div>

          {items.length === 0 ? (
            <div className="p-10 rounded-2xl bg-surface-container border border-outline-variant/25 text-center">
              <p className="text-xs text-on-surface-variant max-w-md mx-auto">{labels.filterEmpty}</p>
            </div>
          ) : (
            <>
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
                        <div
                          key={item.id}
                          className={`w-full rounded-2xl border transition-all flex items-stretch ${
                            item.read
                              ? "bg-surface-container border-outline-variant/25 hover:border-outline"
                              : "bg-surface-container-high border-l-4 border-l-primary border-outline-variant/35 hover:border-primary/60"
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => void openItem(item)}
                            className="flex-1 text-left cursor-pointer p-4 sm:p-5 flex items-start gap-4"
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
                          <button
                            type="button"
                            aria-label={labels.dismiss}
                            title={labels.dismiss}
                            disabled={dismissingId === item.id}
                            onClick={() => void dismissItem(item)}
                            className="shrink-0 px-3 flex items-center text-outline hover:text-error transition-colors disabled:opacity-50"
                          >
                            <span className="material-symbols-outlined text-lg">close</span>
                          </button>
                        </div>
                      ))}
                    </div>
                  </section>
                );
              })}

              {cursor ? (
                <button
                  type="button"
                  onClick={() => void loadMore()}
                  disabled={loadingMore}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-primary hover:underline disabled:opacity-60"
                >
                  {loadingMore ? labels.loadingMore : labels.loadMore}
                  <span className="material-symbols-outlined text-base">expand_more</span>
                </button>
              ) : null}
            </>
          )}

          {busy ? <span className="sr-only">{labels.loadingMore}</span> : null}
        </div>
      )}
    </div>
  );
}
