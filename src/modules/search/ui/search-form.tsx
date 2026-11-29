"use client";

import { useRouter } from "next/navigation";
import React, { useState } from "react";

import type { SearchKind } from "@/src/modules/search/domain/search-types";

export type SearchFormValues = {
  q: string;
  kind: "all" | SearchKind;
  tag: string;
  category: string;
  author: string;
  sort: string;
};

export type SearchFormAuthor = {
  id: string;
  displayName: string;
};

type SearchFormProps = {
  initial: SearchFormValues;
  authors: SearchFormAuthor[];
  /** The resolved copy, built by the server parent so the catalog stays off the client boundary. */
  labels: SearchFormLabels;
};

/** The resolved copy the discovery form island renders. */
export type SearchFormLabels = {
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

/**
 * The discovery island. It owns the query and filters and navigates to `/search` with the
 * chosen values, leaving ranking and rendering to the server component.
 */
export function SearchForm({ initial, authors, labels }: SearchFormProps) {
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
    <form className="filter-panel" onSubmit={handleSubmit}>
      <div className="filter-panel__head">
        <h2>{labels.heading}</h2>
        <p>{labels.lead}</p>
      </div>

      <div className="filter-panel__grid">
        <label className="field field--full filter-panel__query">
          <span>{labels.queryLabel}</span>
          <input
            name="q"
            onChange={(event) => setQ(event.target.value)}
            placeholder={labels.placeholder}
            required
            value={q}
          />
        </label>

        <label className="field">
          <span>{labels.kindLabel}</span>
          <select name="kind" onChange={(event) => setKind(event.target.value)} value={kind}>
            <option value="all">{labels.kindAll}</option>
            <option value="research">{labels.kindResearch}</option>
            <option value="thread">{labels.kindThread}</option>
          </select>
        </label>

        <label className="field">
          <span>{labels.sortLabel}</span>
          <select name="sort" onChange={(event) => setSort(event.target.value)} value={sort}>
            <option value="relevance">{labels.sortRelevance}</option>
            <option value="newest">{labels.sortNewest}</option>
          </select>
        </label>

        <label className="field">
          <span>{labels.tagLabel}</span>
          <input name="tag" onChange={(event) => setTag(event.target.value)} value={tag} />
        </label>

        <label className="field">
          <span>{labels.categoryLabel}</span>
          <input name="category" onChange={(event) => setCategory(event.target.value)} value={category} />
        </label>

        <label className="field">
          <span>{labels.authorLabel}</span>
          <select name="author" onChange={(event) => setAuthor(event.target.value)} value={author}>
            <option value="">{labels.anyAuthor}</option>
            {authors.map((entry) => (
              <option key={entry.id} value={entry.id}>
                {entry.displayName}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="filter-panel__actions">
        <button className="button button--primary button--large" disabled={submitting} type="submit">
          {labels.submit}
        </button>
      </div>
    </form>
  );
}
