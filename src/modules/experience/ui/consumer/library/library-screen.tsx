"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { HeroFrame } from "../primitives";

/** One saved research item, already reduced to the fields the card renders (`ADR-002`). */
export type LibrarySavedItem = {
  id: string;
  title: string;
  summaryBn: string;
  sourceLanguage: string;
  tags: string[];
};

/** A saved item plus the moment it was saved, resolved in the composition root. */
export type LibraryEntry = {
  item: LibrarySavedItem;
  savedAt: string;
};

/**
 * One resumable title for the Continue Watching tab: the same card fields plus the viewer's own
 * account-backed resume position. `durationSeconds` is absent when the linked episode reports no
 * runtime, so the card shows a plain "Resume" label instead of inventing a percentage.
 */
export type LibraryResumeItem = LibrarySavedItem & {
  positionSeconds: number;
  durationSeconds?: number;
};

/**
 * The `My Library` copy, resolved server-side so the catalog never enters the client bundle
 * (`ADR-002`). `savedOn` keeps its `{date}` placeholder and is filled per card by the island.
 */
export type LibraryScreenLabels = {
  eyebrow: string;
  title: string;
  lead: string;
  count: string;
  emptyLead: string;
  emptyLink: string;
  emptyTrail: string;
  badge: string;
  savedOn: string;
  readSummary: string;
  remove: string;
  removing: string;
  removeError: string;
  tabsAria: string;
  tabSaved: string;
  tabWatching: string;
  watchingEmptyLead: string;
  watchingEmptyLink: string;
  watchingEmptyTrail: string;
  resume: string;
};

/** The remove island each card owns: one DELETE, then a server refresh so the card drops out. */
function LibraryRemoveButton({
  itemId,
  labels,
}: {
  itemId: string;
  labels: Pick<LibraryScreenLabels, "remove" | "removing" | "removeError">;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  async function remove() {
    if (pending) {
      return;
    }

    setPending(true);
    setErrorMessage("");

    try {
      const response = await fetch(`/api/library/items/${itemId}`, {
        method: "DELETE",
        credentials: "include",
      });

      if (!response.ok) {
        const payload = (await response.json().catch(() => undefined)) as
          | { error?: { message?: string } }
          | undefined;

        throw new Error(payload?.error?.message || labels.removeError);
      }

      router.refresh();
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : labels.removeError);
    } finally {
      setPending(false);
    }
  }

  return (
    <span className="inline-flex items-center gap-2">
      <button
        className="inline-flex items-center gap-1.5 text-[11px] font-bold text-on-surface-variant hover:text-error transition-colors disabled:opacity-60"
        disabled={pending}
        onClick={() => void remove()}
        type="button"
      >
        <span className="material-symbols-outlined text-base">bookmark_remove</span>
        {pending ? labels.removing : labels.remove}
      </button>
      {errorMessage ? (
        <span className="text-[10px] text-error" role="alert">
          {errorMessage}
        </span>
      ) : null}
    </span>
  );
}

/** One saved card: a kind badge and tag chips, the title, the Bangla summary, and the actions. */
function LibraryCard({ entry, labels }: { entry: LibraryEntry; labels: LibraryScreenLabels }) {
  const { item, savedAt } = entry;

  return (
    <article className="flex flex-col gap-3 rounded-2xl border border-outline-variant/35 bg-surface-container p-5 transition-colors hover:border-primary/50">
      <div className="flex flex-wrap items-center gap-2">
        <span className="px-2 py-0.5 rounded bg-primary/15 text-primary text-[10px] font-bold uppercase tracking-wide">
          {labels.badge}
        </span>
        {item.tags.slice(0, 2).map((tag) => (
          <span
            className="px-2 py-0.5 rounded-full bg-surface-container-high text-[10px] font-semibold text-on-surface-variant"
            key={tag}
          >
            {tag}
          </span>
        ))}
      </div>

      <h3 className="font-headline font-bold text-base text-on-surface">
        <Link className="hover:text-primary transition-colors" href={`/content/${item.id}`}>
          {item.title}
        </Link>
      </h3>

      <p className="text-xs text-on-surface-variant leading-relaxed line-clamp-3" lang="bn">
        {item.summaryBn}
      </p>

      <div className="mt-auto flex flex-wrap items-center justify-between gap-3 border-t border-outline-variant/35 pt-3">
        <span className="text-[11px] text-on-surface-variant">
          {item.sourceLanguage.toUpperCase()} · {labels.savedOn.replace("{date}", savedAt.slice(0, 10))}
        </span>
        <div className="flex items-center gap-4">
          <Link
            className="inline-flex items-center gap-1.5 text-[11px] font-bold text-primary hover:underline"
            href={`/content/${item.id}`}
          >
            {labels.readSummary}
            <span className="material-symbols-outlined text-base">arrow_forward</span>
          </Link>
          <LibraryRemoveButton itemId={item.id} labels={labels} />
        </div>
      </div>
    </article>
  );
}

/**
 * One resumable card: the cover, the title, and the truthful resume bar. It reuses the saved-item
 * fields but links to the watch surface (`/archive/<id>`) so the player resumes from the position
 * the member left off at, and it carries no remove control — un-finishing a title is done from the
 * player, not the reading list.
 */
function LibraryResumeCard({
  item,
  labels,
}: {
  item: LibraryResumeItem;
  labels: LibraryScreenLabels;
}) {
  const progress =
    item.durationSeconds && item.durationSeconds > 0
      ? Math.min(100, Math.max(0, Math.round((item.positionSeconds / item.durationSeconds) * 100)))
      : undefined;

  return (
    <article className="flex flex-col gap-3 rounded-2xl border border-outline-variant/35 bg-surface-container p-5 transition-colors hover:border-primary/50">
      <div className="flex flex-wrap items-center gap-2">
        {item.tags.slice(0, 2).map((tag) => (
          <span
            className="px-2 py-0.5 rounded-full bg-surface-container-high text-[10px] font-semibold text-on-surface-variant"
            key={tag}
          >
            {tag}
          </span>
        ))}
      </div>

      <h3 className="font-headline font-bold text-base text-on-surface">
        <Link className="hover:text-primary transition-colors" href={`/archive/${item.id}`}>
          {item.title}
        </Link>
      </h3>

      <p className="text-xs text-on-surface-variant leading-relaxed line-clamp-3" lang="bn">
        {item.summaryBn}
      </p>

      <div className="mt-auto flex flex-wrap items-center justify-between gap-3 border-t border-outline-variant/35 pt-3">
        <span className="text-[11px] text-on-surface-variant">{item.sourceLanguage.toUpperCase()}</span>
        <Link
          className="inline-flex items-center gap-1.5 text-[11px] font-bold text-primary hover:underline"
          href={`/archive/${item.id}`}
        >
          {labels.resume}
          <span className="material-symbols-outlined text-base">play_arrow</span>
        </Link>
      </div>

      <div className="h-1 overflow-hidden rounded-full bg-surface-container-high">
        <div
          className="h-full rounded-full bg-primary"
          style={{ width: `${progress ?? 0}%` }}
        />
      </div>
    </article>
  );
}

/**
 * The `okhor-new` `My Library`. The shell supplies the header, sidebar, and mobile nav; this screen
 * owns the hero and the Saved / Continue Watching tab set. Both panels render only real fields: the
 * Saved tab is the library module's saves and the Continue Watching tab is the member's own
 * account-backed resume state — no synthesized clusters, sort orders, or counts. Every remove posts
 * to the unchanged `DELETE /api/library/items/[id]` and refreshes the server read.
 */
export function LibraryScreen({
  entries,
  resumeItems,
  labels,
}: {
  entries: LibraryEntry[];
  resumeItems: LibraryResumeItem[];
  labels: LibraryScreenLabels;
}) {
  const [tab, setTab] = useState<"saved" | "watching">("saved");
  const tabs: Array<["saved" | "watching", string]> = [
    ["saved", labels.tabSaved],
    ["watching", labels.tabWatching],
  ];

  return (
    <div className="-mx-4 bg-gradient-to-b from-primary/[0.06] via-surface to-surface text-on-surface sm:-mx-6 lg:-mx-8">
      <div className="mx-auto w-full max-w-[1188px] px-6 pt-6 lg:px-12">
        <HeroFrame
          eyebrow={labels.eyebrow}
          title={labels.title}
          lead={labels.lead}
          actions={
            entries.length > 0 ? (
              <span className="rounded-full border border-outline-variant/35 bg-surface-container-high px-3 py-1 text-[11px] font-bold text-on-surface-variant">
                {labels.count}
              </span>
            ) : undefined
          }
        />
      </div>
      <div className="mx-auto w-full max-w-[1188px] px-6 pb-16 pt-6 lg:px-12">
        {/* Netflix "My Netflix"-style personal hub strip: quick 1-tap access to Profile, Community,
            History, Downloads, and Account Settings right from My Okkhor. */}
        <nav
          aria-label="My Okkhor shortcuts"
          className="mb-6 flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar"
        >
          {[
            { href: "/profiles", icon: "switch_account", label: "Profiles" },
            { href: "/community", icon: "forum", label: "Community" },
            { href: "/account/history", icon: "history", label: "Watch History" },
            { href: "/library/downloads", icon: "download", label: "Downloads" },
            { href: "/account", icon: "manage_accounts", label: "Account Settings" },
          ].map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-xl border border-outline-variant/35 bg-surface-container px-3.5 py-2 text-xs font-bold text-on-surface-variant transition-colors hover:border-primary/50 hover:text-on-surface"
            >
              <span aria-hidden className="material-symbols-outlined text-base text-primary">
                {item.icon}
              </span>
              <span>{item.label}</span>
            </Link>
          ))}
        </nav>

        <div
          role="tablist"
          aria-label={labels.tabsAria}
          className="mb-6 inline-flex gap-1 rounded-xl border border-outline-variant/35 bg-surface-container-low p-1"
        >
          {tabs.map(([value, label]) => (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={tab === value}
              onClick={() => setTab(value)}
              className={`rounded-lg px-4 py-2 text-xs font-bold transition-colors ${
                tab === value ? "bg-primary text-on-primary" : "text-on-surface-variant hover:text-on-surface"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === "saved" &&
          (entries.length === 0 ? (
            <p className="rounded-2xl border border-outline-variant/35 bg-surface-container-low p-8 text-center text-sm text-on-surface-variant">
              {labels.emptyLead}{" "}
              <Link className="font-bold text-primary hover:underline" href="/archive">
                {labels.emptyLink}
              </Link>{" "}
              {labels.emptyTrail}
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">
              {entries.map((entry) => (
                <LibraryCard entry={entry} key={entry.item.id} labels={labels} />
              ))}
            </div>
          ))}

        {tab === "watching" &&
          (resumeItems.length === 0 ? (
            <p className="rounded-2xl border border-outline-variant/35 bg-surface-container-low p-8 text-center text-sm text-on-surface-variant">
              {labels.watchingEmptyLead}{" "}
              <Link className="font-bold text-primary hover:underline" href="/archive">
                {labels.watchingEmptyLink}
              </Link>{" "}
              {labels.watchingEmptyTrail}
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">
              {resumeItems.map((item) => (
                <LibraryResumeCard item={item} key={item.id} labels={labels} />
              ))}
            </div>
          ))}
      </div>
    </div>
  );
}
