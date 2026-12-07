"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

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
 * The `My Library` copy, resolved server-side so the catalog never enters the client bundle
 * (`ADR-002`). `savedOn` keeps its `{date}` placeholder and is filled per card by the island.
 */
export type LibraryScreenLabels = {
  crumbAria: string;
  crumbPersonal: string;
  crumbCurrent: string;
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
    <article className="p-5 rounded-2xl bg-surface-container border border-outline-variant/20 hover:border-primary/40 transition-colors flex flex-col gap-3">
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

      <div className="mt-auto pt-3 border-t border-outline-variant/15 flex flex-wrap items-center justify-between gap-3">
        <span className="text-[11px] text-outline">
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
 * The `okhor-new` `My Library`. The shell supplies the header, sidebar, and mobile nav; this screen
 * owns the hero and the saved-items grid. It shows only real fields — the library module returns
 * saves, so clusters, sort tabs, and pagination are deliberately omitted rather than faked. Every
 * remove posts to the unchanged `DELETE /api/library/items/[id]` and refreshes the server read.
 */
export function LibraryScreen({
  entries,
  labels,
}: {
  entries: LibraryEntry[];
  labels: LibraryScreenLabels;
}) {
  return (
    <div className="space-y-6">
      <section className="p-6 sm:p-8 rounded-3xl bg-gradient-to-br from-surface-container via-surface-container to-primary/10 border border-outline-variant/25">
        <nav aria-label={labels.crumbAria} className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-widest text-outline">
          <span>{labels.crumbPersonal}</span>
          <span aria-hidden="true">›</span>
          <span className="text-primary">{labels.crumbCurrent}</span>
        </nav>
        <h1 className="font-headline text-2xl sm:text-3xl font-extrabold tracking-tight text-on-surface mt-2">
          {labels.title}
        </h1>
        <p className="text-sm text-on-surface-variant mt-2 max-w-2xl">{labels.lead}</p>
        {entries.length > 0 ? (
          <span className="inline-block mt-4 px-3 py-1 rounded-full bg-surface-container-high text-[11px] font-bold text-on-surface-variant">
            {labels.count}
          </span>
        ) : null}
      </section>

      {entries.length === 0 ? (
        <p className="p-8 rounded-2xl bg-surface-container border border-outline-variant/20 text-sm text-on-surface-variant text-center">
          {labels.emptyLead}{" "}
          <Link className="text-primary hover:underline font-bold" href="/archive">
            {labels.emptyLink}
          </Link>{" "}
          {labels.emptyTrail}
        </p>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-5">
          {entries.map((entry) => (
            <LibraryCard entry={entry} key={entry.item.id} labels={labels} />
          ))}
        </div>
      )}
    </div>
  );
}
