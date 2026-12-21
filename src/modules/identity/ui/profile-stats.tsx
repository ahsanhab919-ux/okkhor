import React from "react";

/** The localized copy the stat strip needs, resolved server-side (`ADR-002`). */
export type ProfileStatsLabels = {
  saved: string;
  authored: string;
  threads: string;
};

/**
 * The member's footprint as a compact stat strip: saved items, authored research items, and
 * community threads. Read-only — the counts are resolved by the page (the composition root) and
 * passed as plain numbers. `saved` is optional: the public `/u/[id]` page omits it because the
 * reading list is private, and `threads` is optional because an anonymous visitor is not shown the
 * members-only thread count (`WP4 §6`).
 */
export function ProfileStats({
  saved,
  authored,
  threads,
  labels,
}: {
  saved?: number;
  authored: number;
  threads?: number;
  labels: ProfileStatsLabels;
}) {
  const cells = [
    ...(saved === undefined ? [] : [{ key: "saved", value: saved, label: labels.saved }]),
    { key: "authored", value: authored, label: labels.authored },
    ...(threads === undefined ? [] : [{ key: "threads", value: threads, label: labels.threads }]),
  ];

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
      {cells.map((cell) => (
        <div
          className="flex flex-col gap-1 rounded-2xl border border-outline-variant/35 bg-surface-container px-5 py-4"
          key={cell.key}
        >
          <strong className="font-headline text-2xl font-extrabold text-on-surface">
            {cell.value}
          </strong>
          <span className="text-xs font-semibold text-on-surface-variant">{cell.label}</span>
        </div>
      ))}
    </div>
  );
}
