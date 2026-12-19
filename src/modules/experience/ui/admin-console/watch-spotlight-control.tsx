"use client";

import { useState } from "react";

import { fetchWithStaffSession } from "@/src/modules/identity/client/session-client";

export type SpotlightDisciplineOption = {
  key: string;
  label: string;
  count: number;
};

export function WatchSpotlightControl({
  initialSpotlight,
  options,
}: {
  initialSpotlight: string | null;
  options: SpotlightDisciplineOption[];
}) {
  const [selected, setSelected] = useState<string>(initialSpotlight ?? "");
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: "ok" | "err"; text: string } | null>(null);

  async function handleSave() {
    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetchWithStaffSession("/api/admin/watch-spotlight", {
        method: "PUT",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ spotlightDiscipline: selected || null }),
      });

      if (!res.ok) {
        throw new Error("Could not update spotlight");
      }

      const label = selected
        ? options.find((o) => o.key === selected)?.label ?? selected
        : "Auto (largest discipline)";
      setFeedback({
        tone: "ok",
        text: `Watch Spotlight updated to ${label}.`,
      });
    } catch {
      setFeedback({
        tone: "err",
        text: "Could not save spotlight setting right now.",
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="p-5 rounded-2xl bg-surface-container border border-outline-variant/20 mb-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1 max-w-xl">
          <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-primary">
            Watch Editorial Control
          </p>
          <h2 className="font-headline font-bold text-base text-on-surface">
            Featured Discipline Spotlight
          </h2>
          <p className="text-xs text-on-surface-variant">
            Choose which discipline is promoted in the single Spotlight section on{" "}
            <code className="font-mono">/archive</code>. The promoted discipline is automatically
            excluded from the regular rails below so it never appears twice.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <label htmlFor="watch-spotlight-select" className="sr-only">
            Promoted Watch discipline
          </label>
          <select
            id="watch-spotlight-select"
            value={selected}
            onChange={(e) => setSelected(e.target.value)}
            className="rounded-xl border border-outline-variant/40 bg-surface-container-low px-3.5 py-2 text-xs font-semibold text-on-surface focus:border-primary focus:outline-none"
          >
            <option value="">Auto (largest discipline)</option>
            {options.map((opt) => (
              <option key={opt.key} value={opt.key}>
                {opt.label} ({opt.count})
              </option>
            ))}
          </select>

          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave()}
            className="rounded-xl bg-[#0072d2] px-4 py-2 text-xs font-bold text-white hover:bg-[#0063e5] disabled:opacity-50 transition-colors"
          >
            {saving ? "Saving…" : "Save Spotlight"}
          </button>
        </div>
      </div>

      {feedback ? (
        <p
          role="status"
          className={`mt-3 text-xs font-semibold ${
            feedback.tone === "ok"
              ? "text-emerald-700 dark:text-emerald-400"
              : "text-error"
          }`}
        >
          {feedback.text}
        </p>
      ) : null}
    </section>
  );
}
