"use client";

import Link from "next/link";
import { useState } from "react";

/** One poster in the taste grid. The cover URL is pre-resolved server-side, so no catalog ships. */
export type TastePickerItem = {
  id: string;
  title: string;
  coverUrl: string;
};

/** The localized copy the island renders, resolved server-side (`ADR-002`). */
export type TastePickerLabels = {
  hint: string;
  /** `{count}` / `{total}` are interpolated by the island — the only client-side copy it owns. */
  selected: string;
  saved: string;
  error: string;
};

type ApiErrorShape = { error?: { message?: string } };

function interpolate(template: string, params: Record<string, string | number>) {
  return template.replace(/\{(\w+)\}/g, (_match, key: string) =>
    key in params ? String(params[key]) : `{${key}}`,
  );
}

/**
 * The taste montage island. It reuses the shipped library write paths exactly as `SaveItemButton`
 * does — `POST /api/library/items` to add and `DELETE /api/library/items/[id]` to remove — so a
 * pick lands in `saved_items`, the same table the home rails and the tag-affinity ranker already
 * read. There is no new endpoint, no new table, and no client-side catalog: the posters arrive as
 * plain props. Selection is saved **on tap** (optimistic single toggle), so "Finish" is pure
 * navigation and a mid-grid reload still shows the real saved state from `initialSelected`.
 */
export function TastePicker({
  items,
  initialSelected,
  limit,
  finishHref,
  labels,
}: {
  items: TastePickerItem[];
  /** The member's already-saved ids — the same set a reload would resolve from `saved_items`. */
  initialSelected: string[];
  /** The maximum picks (`ONBOARDING_TASTE_LIMIT`). A tap beyond it is refused, not silently dropped. */
  limit: number;
  /** Where "Finish" goes once the member is done (`next`, or `/home`). */
  finishHref: string;
  labels: TastePickerLabels;
}) {
  const [selected, setSelected] = useState<string[]>(initialSelected);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState("");

  const atLimit = selected.length >= limit;

  async function toggle(itemId: string) {
    if (pendingId) {
      return;
    }

    const isSelected = selected.includes(itemId);

    if (!isSelected && atLimit) {
      return;
    }

    setPendingId(itemId);
    setErrorMessage("");

    try {
      const response = isSelected
        ? await fetch(`/api/library/items/${itemId}`, { method: "DELETE", credentials: "include" })
        : await fetch("/api/library/items", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            credentials: "include",
            body: JSON.stringify({ itemId }),
          });

      if (!response.ok) {
        const payload = (await response.json().catch(() => undefined)) as ApiErrorShape | undefined;
        throw new Error(payload?.error?.message || labels.error);
      }

      setSelected((prev) => (isSelected ? prev.filter((id) => id !== itemId) : [...prev, itemId]));
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : labels.error);
    } finally {
      setPendingId(null);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <p className="text-sm font-semibold text-on-surface-variant">
        {labels.hint} · {interpolate(labels.selected, { count: selected.length, total: limit })}
      </p>

      <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
        {items.map((item) => {
          const isSelected = selected.includes(item.id);
          const disabled = pendingId === item.id || (!isSelected && atLimit);

          return (
            <li key={item.id}>
              <button
                aria-pressed={isSelected}
                className={`group relative w-full overflow-hidden rounded-xl border text-left transition-colors ${
                  isSelected
                    ? "border-primary ring-2 ring-primary"
                    : "border-outline-variant/30 hover:border-primary/60"
                }`}
                disabled={disabled}
                onClick={() => {
                  void toggle(item.id);
                }}
                type="button"
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- poster art is a CDN URL, not a local asset; next/image adds no value here. */}
                <img alt="" className="aspect-[2/3] w-full object-cover" src={item.coverUrl} />
                <span className="block px-3 py-2 text-xs font-bold text-on-surface">{item.title}</span>
                {isSelected ? (
                  <span className="absolute right-2 top-2 inline-flex items-center rounded bg-primary px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-on-primary">
                    {labels.saved}
                  </span>
                ) : null}
              </button>
            </li>
          );
        })}
      </ul>

      {errorMessage ? (
        <p className="session-banner session-banner--error" role="alert">
          {errorMessage}
        </p>
      ) : null}

      <div>
        <Link className="text-sm font-bold text-primary underline" href={finishHref}>
          {labels.hint}
        </Link>
      </div>
    </div>
  );
}
