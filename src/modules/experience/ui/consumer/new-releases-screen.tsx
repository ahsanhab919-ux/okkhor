"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";

import { localizePath } from "@/src/modules/platform/domain/locale-path";
import type { Locale } from "@/src/modules/platform/domain/locale";
import { useScholarOsChrome } from "../scholar-os/scholar-os-chrome";

export type NewReleaseItem = {
  id: string;
  title: string;
  summary: string;
  discipline: string;
  publishedAt: string;
  posterSrc: string;
  durationSeconds?: number;
  accessLevel?: "free" | "members_only";
  saved: boolean;
};

export type UpcomingSessionItem = {
  id: string;
  title: string;
  startsAt: string;
  hostName: string;
  status: string;
};

type NewTab = "latest" | "top10" | "sessions";

function formatRuntime(seconds?: number): string {
  if (!seconds || seconds <= 0) return "";
  const mins = Math.floor(seconds / 60);
  return mins > 0 ? `${mins}m` : `${seconds}s`;
}

/**
 * Okkhor's "New & Upcoming" discovery feed (Netflix "New & Hot"): combines newly published
 * research episodes, Top 10 archival monographs, and upcoming live scholar sessions with
 * one-tap account-backed Save / Remind Me actions (`/api/library/items`).
 */
export function NewReleasesScreen({
  items,
  sessions,
  isAuthenticated,
  locale = "en",
}: {
  items: NewReleaseItem[];
  sessions: UpcomingSessionItem[];
  isAuthenticated: boolean;
  locale?: Locale;
}) {
  const { showToast } = useScholarOsChrome();
  const [tab, setTab] = useState<NewTab>("latest");
  const [savedIds, setSavedIds] = useState<Set<string>>(
    () => new Set(items.filter((item) => item.saved).map((item) => item.id)),
  );
  const [pendingId, setPendingId] = useState<string | null>(null);

  async function toggleSave(itemId: string) {
    if (pendingId) return;
    if (!isAuthenticated) {
      showToast("Sign in to save releases and set reminders.", "info");
      return;
    }

    const currentlySaved = savedIds.has(itemId);
    setPendingId(itemId);
    setSavedIds((prev) => {
      const next = new Set(prev);
      if (currentlySaved) next.delete(itemId);
      else next.add(itemId);
      return next;
    });

    try {
      const res = currentlySaved
        ? await fetch(`/api/library/items/${encodeURIComponent(itemId)}`, {
            method: "DELETE",
            credentials: "include",
          })
        : await fetch("/api/library/items", {
            method: "POST",
            credentials: "include",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ itemId }),
          });

      if (!res.ok) throw new Error("Failed");
      showToast(
        currentlySaved ? "Removed from your library." : "Saved to your library & reminders.",
        "success",
      );
    } catch {
      setSavedIds((prev) => {
        const revert = new Set(prev);
        if (currentlySaved) revert.add(itemId);
        else revert.delete(itemId);
        return revert;
      });
      showToast("Could not update your library right now.", "warning");
    } finally {
      setPendingId(null);
    }
  }

  const displayedItems = tab === "top10" ? items.slice(0, 10) : items;

  return (
    <section className="mx-auto w-full max-w-5xl space-y-6 py-4">
      <header className="space-y-2">
        <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-primary">
          New &amp; Upcoming
        </p>
        <h1 className="font-headline text-3xl font-extrabold tracking-tight text-on-surface sm:text-4xl">
          Fresh from the Archive
        </h1>
        <p className="max-w-2xl text-sm text-on-surface-variant">
          Newly published bilingual monographs, top research episodes, and upcoming live scholar
          sessions.
        </p>
      </header>

      <div
        role="tablist"
        aria-label="New releases filters"
        className="flex flex-wrap gap-2"
      >
        {(
          [
            ["latest", "New This Week", "local_fire_department"],
            ["top10", "Top 10 Archive", "trending_up"],
            ["sessions", `Upcoming Sessions (${sessions.length})`, "event"],
          ] as const
        ).map(([key, label, icon]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={`inline-flex items-center gap-1.5 rounded-full border px-4 py-2 text-xs font-bold transition-colors ${
              tab === key
                ? "border-primary bg-primary text-on-primary"
                : "border-outline-variant/40 bg-surface-container text-on-surface-variant hover:border-outline hover:text-on-surface"
            }`}
          >
            <span aria-hidden className="material-symbols-outlined text-base">
              {icon}
            </span>
            <span>{label}</span>
          </button>
        ))}
      </div>

      {tab === "sessions" ? (
        sessions.length === 0 ? (
          <div className="rounded-2xl border border-outline-variant/30 bg-surface-container p-8 text-center">
            <p className="text-sm text-on-surface-variant">
              No upcoming live scholar sessions scheduled right now.
            </p>
            <Link
              href={localizePath(locale, "/sessions")}
              className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-bold text-on-primary"
            >
              View all sessions
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {sessions.map((session) => (
              <article
                key={session.id}
                className="flex flex-col justify-between rounded-2xl border border-outline-variant/30 bg-surface-container p-5"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-full bg-primary/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-primary">
                      {session.status}
                    </span>
                    <span className="text-xs font-medium text-on-surface-variant">
                      {session.startsAt.slice(0, 10)}
                    </span>
                  </div>
                  <h2 className="font-headline text-lg font-bold text-on-surface">
                    {session.title}
                  </h2>
                  <p className="text-xs text-on-surface-variant">Hosted by {session.hostName}</p>
                </div>
                <div className="mt-4">
                  <Link
                    href={localizePath(locale, `/sessions/${session.id}`)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-outline-variant/40 bg-surface-container-high px-4 py-2 text-xs font-bold text-on-surface hover:border-primary"
                  >
                    <span className="material-symbols-outlined text-base">notifications_active</span>
                    <span>View &amp; RSVP</span>
                  </Link>
                </div>
              </article>
            ))}
          </div>
        )
      ) : (
        <div className="space-y-4">
          {displayedItems.map((item, idx) => {
            const isSaved = savedIds.has(item.id);
            const runtime = formatRuntime(item.durationSeconds);

            return (
              <article
                key={item.id}
                className="grid grid-cols-1 gap-4 overflow-hidden rounded-2xl border border-outline-variant/30 bg-surface-container p-4 sm:grid-cols-[260px_minmax(0,1fr)] sm:items-center"
              >
                <Link
                  href={localizePath(locale, `/archive/${item.id}`)}
                  className="group relative aspect-video w-full overflow-hidden rounded-xl bg-black/40"
                >
                  <Image
                    src={item.posterSrc}
                    alt={item.title}
                    fill
                    sizes="(max-width: 640px) 100vw, 260px"
                    className="object-cover transition-transform duration-500 group-hover:scale-105"
                  />
                  {/* eslint-disable-next-line @next/next/no-img-element -- decorative brand monogram */}
                  <img
                    alt=""
                    aria-hidden="true"
                    className="pointer-events-none absolute left-2.5 top-2.5 h-5 w-5 opacity-90 drop-shadow-[0_1px_4px_rgba(0,0,0,0.85)]"
                    height={20}
                    src="/brand/okkhor-mark-reverse.svg"
                    width={20}
                  />
                  {tab === "top10" ? (
                    <span className="absolute right-2 top-2 rounded bg-[#0072d2] px-2 py-0.5 text-[10px] font-extrabold text-white">
                      #{idx + 1}
                    </span>
                  ) : null}
                </Link>

                <div className="flex flex-col justify-between gap-3">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold text-on-surface-variant">
                      <span className="rounded bg-surface-container-high px-2 py-0.5 text-on-surface">
                        {item.discipline}
                      </span>
                      {item.accessLevel ? (
                        <span className="rounded bg-primary/15 px-2 py-0.5 text-primary uppercase">
                          {item.accessLevel === "free" ? "Free" : "Members"}
                        </span>
                      ) : null}
                      <span>{item.publishedAt.slice(0, 10)}</span>
                      {runtime ? <span>· {runtime}</span> : null}
                    </div>
                    <h2 className="font-headline text-lg font-extrabold text-on-surface">
                      <Link href={localizePath(locale, `/archive/${item.id}`)} className="hover:text-primary">
                        {item.title}
                      </Link>
                    </h2>
                    <p className="line-clamp-2 text-xs leading-relaxed text-on-surface-variant">
                      {item.summary}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      href={localizePath(locale, `/archive/${item.id}`)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#0072d2] px-4 py-2 text-xs font-bold text-white hover:bg-[#0063e5]"
                    >
                      <span className="material-symbols-outlined text-base">play_arrow</span>
                      <span>Watch now</span>
                    </Link>
                    <button
                      type="button"
                      disabled={pendingId === item.id}
                      onClick={() => void toggleSave(item.id)}
                      className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold transition-colors ${
                        isSaved
                          ? "border-primary bg-primary/10 text-primary"
                          : "border-outline-variant/40 bg-surface-container-high text-on-surface hover:border-outline"
                      }`}
                    >
                      <span className="material-symbols-outlined text-base">
                        {isSaved ? "check" : "bookmark_add"}
                      </span>
                      <span>{isSaved ? "Saved" : "Remind Me / Save"}</span>
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
