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
    <div className="stats-grid">
      {cells.map((cell) => (
        <div className="stat-card" key={cell.key}>
          <strong>{cell.value}</strong>
          <span>{cell.label}</span>
        </div>
      ))}
    </div>
  );
}
