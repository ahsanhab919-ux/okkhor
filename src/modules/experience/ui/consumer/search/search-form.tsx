"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import type { SearchKind } from "@/src/modules/search/domain/search-types";

/** The current filter selection the form seeds itself from (`ADR-002`: plain strings only). */
export type ConsumerSearchFormValues = {
  q: string;
  kind: "all" | SearchKind;
  tag: string;
  category: string;
  author: string;
  sort: string;
};

/** One selectable author, already reduced to the two fields the `<option>` renders. */
export type ConsumerSearchAuthor = {
  id: string;
  displayName: string;
};

/**
 * The resolved discovery-form copy, built server-side so the i18n catalog never enters the client
 * bundle (`ADR-002`).
 */
export type ConsumerSearchFormLabels = {
  heading: string;
  lead: string;
  queryLabel: string;
  placeholder: string;
  kindLabel: string;
  kindAll: string;
  kindResearch: string;
  kindThread: string;
  sortLabel: string;
  sortRelevance: string;
  sortNewest: string;
  tagLabel: string;
  categoryLabel: string;
  authorLabel: string;
  anyAuthor: string;
  submit: string;
};

const FIELD_CLASS =
  "w-full px-3 py-2.5 rounded-lg bg-surface-container-high border border-outline-variant/25 text-sm text-on-surface placeholder:text-outline focus:outline-none focus:border-primary transition-colors";
const LABEL_CLASS = "text-[11px] font-bold uppercase tracking-widest text-on-surface-variant";

/**
 * The `okhor-new` discovery island. It owns the query and filters and navigates to `/search` with
 * the chosen values, leaving ranking and rendering to the server component — the same contract as
 * the retired legacy island, restyled for the shell.
 */
export function ConsumerSearchForm({
  initial,
  authors,
  labels,
}: {
  initial: ConsumerSearchFormValues;
  authors: ConsumerSearchAuthor[];
  labels: ConsumerSearchFormLabels;
}) {
  const router = useRouter();
  const [q, setQ] = useState(initial.q);
  const [kind, setKind] = useState<string>(initial.kind);
  const [tag, setTag] = useState(initial.tag);
  const [category, setCategory] = useState(initial.category);
  const [author, setAuthor] = useState(initial.author);
  const [sort, setSort] = useState(initial.sort);
  const [submitting, setSubmitting] = useState(false);

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (submitting) {
      return;
    }

    setSubmitting(true);

    const params = new URLSearchParams();

    if (q.trim()) {
      params.set("q", q.trim());
    }

    if (kind && kind !== "all") {
      params.set("kind", kind);
    }

    if (tag.trim()) {
      params.set("tag", tag.trim());
    }

    if (category.trim()) {
      params.set("category", category.trim());
    }

    if (author) {
      params.set("author", author);
    }

    if (sort && sort !== "relevance") {
      params.set("sort", sort);
    }

    const queryString = params.toString();

    router.push(queryString ? `/search?${queryString}` : "/search");
    router.refresh();
  }

  return (
    <form
      className="flex flex-col gap-5 p-5 sm:p-6 rounded-2xl bg-surface-container border border-outline-variant/20"
      onSubmit={handleSubmit}
    >
      <div className="flex flex-col gap-1">
        <h2 className="font-headline text-lg font-bold text-on-surface">{labels.heading}</h2>
        <p className="text-xs text-on-surface-variant">{labels.lead}</p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <label className="flex flex-col gap-1.5 sm:col-span-2">
          <span className={LABEL_CLASS}>{labels.queryLabel}</span>
          <input
            className={FIELD_CLASS}
            name="q"
            onChange={(event) => setQ(event.target.value)}
            placeholder={labels.placeholder}
            required
            value={q}
          />
        </label>

        <label className="flex flex-col gap-1.5">
          <span className={LABEL_CLASS}>{labels.kindLabel}</span>
          <select
            className={FIELD_CLASS}
            name="kind"
            onChange={(event) => setKind(event.target.value)}
            value={kind}
          >
            <option value="all">{labels.kindAll}</option>
            <option value="research">{labels.kindResearch}</option>
            <option value="thread">{labels.kindThread}</option>
          </select>
        </label>

        <label className="flex flex-col gap-1.5">
          <span className={LABEL_CLASS}>{labels.sortLabel}</span>
          <select
            className={FIELD_CLASS}
            name="sort"
            onChange={(event) => setSort(event.target.value)}
            value={sort}
          >
            <option value="relevance">{labels.sortRelevance}</option>
            <option value="newest">{labels.sortNewest}</option>
          </select>
        </label>

        <label className="flex flex-col gap-1.5">
          <span className={LABEL_CLASS}>{labels.tagLabel}</span>
          <input
            className={FIELD_CLASS}
            name="tag"
            onChange={(event) => setTag(event.target.value)}
            value={tag}
          />
        </label>

        <label className="flex flex-col gap-1.5">
          <span className={LABEL_CLASS}>{labels.categoryLabel}</span>
          <input
            className={FIELD_CLASS}
            name="category"
            onChange={(event) => setCategory(event.target.value)}
            value={category}
          />
        </label>

        <label className="flex flex-col gap-1.5 sm:col-span-2">
          <span className={LABEL_CLASS}>{labels.authorLabel}</span>
          <select
            className={FIELD_CLASS}
            name="author"
            onChange={(event) => setAuthor(event.target.value)}
            value={author}
          >
            <option value="">{labels.anyAuthor}</option>
            {authors.map((entry) => (
              <option key={entry.id} value={entry.id}>
                {entry.displayName}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="flex justify-end">
        <button
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-primary text-on-primary text-sm font-bold hover:opacity-90 transition-opacity disabled:opacity-60"
          disabled={submitting}
          type="submit"
        >
          <span aria-hidden="true" className="material-symbols-outlined text-base">
            search
          </span>
          {labels.submit}
        </button>
      </div>
    </form>
  );
}
