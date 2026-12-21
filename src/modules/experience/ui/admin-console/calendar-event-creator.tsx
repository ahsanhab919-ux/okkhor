"use client";

import { useState } from "react";

export function CalendarEventCreator() {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [region, setRegion] = useState("BD");
  const [expectedImpact, setExpectedImpact] = useState<"low" | "medium" | "high" | "critical">("medium");
  const [confidence, setConfidence] = useState<"low" | "medium" | "high">("high");
  const [windowStart, setWindowStart] = useState("");
  const [windowEnd, setWindowEnd] = useState("");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function submit() {
    if (!name.trim() || !windowStart || !windowEnd) return;
    setBusy(true);
    setMessage(null);
    try {
      const startIso = new Date(windowStart).toISOString();
      const endIso = new Date(windowEnd).toISOString();
      const expiresIso = new Date(new Date(windowEnd).getTime() + 7 * 86400_000).toISOString();
      const res = await fetch("/api/operational-calendar/events", {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          region: region.trim() || "BD",
          timezone: "Asia/Dhaka",
          expectedImpact,
          confidence,
          recurrence: "none",
          windowStart: startIso,
          windowEnd: endIso,
          expiresAt: expiresIso,
          owner: "admin-console",
          notes: notes.trim() || undefined,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
      if (!res.ok) {
        setMessage(json.error?.message ?? "Could not create readiness window.");
        return;
      }
      setName("");
      setNotes("");
      setMessage("Readiness window recorded. Refresh to see it in the list.");
    } catch {
      setMessage("Network error while creating readiness window.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-4 pt-4 border-t border-outline-variant/20">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="text-xs font-bold text-primary hover:underline"
      >
        {open ? "Hide Readiness Window Form" : "+ Add Regional Readiness Window"}
      </button>

      {open && (
        <div className="mt-3 grid grid-cols-1 md:grid-cols-2 gap-3">
          <input
            type="text"
            placeholder="Event Name (e.g. HSC Exam Peak / Eid Holiday)"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="rounded-xl border border-outline-variant/35 bg-surface-container-low px-3 py-2 text-xs text-on-surface"
          />
          <input
            type="text"
            placeholder="Region (e.g. BD, IN, BD+IN)"
            value={region}
            onChange={(e) => setRegion(e.target.value)}
            className="rounded-xl border border-outline-variant/35 bg-surface-container-low px-3 py-2 text-xs text-on-surface"
          />
          <select
            value={expectedImpact}
            onChange={(e) => setExpectedImpact(e.target.value as "low" | "medium" | "high" | "critical")}
            aria-label="Expected impact"
            className="rounded-xl border border-outline-variant/35 bg-surface-container-low px-3 py-2 text-xs text-on-surface"
          >
            <option value="low">Impact: Low</option>
            <option value="medium">Impact: Medium</option>
            <option value="high">Impact: High</option>
            <option value="critical">Impact: Critical</option>
          </select>
          <select
            value={confidence}
            onChange={(e) => setConfidence(e.target.value as "low" | "medium" | "high")}
            aria-label="Confidence"
            className="rounded-xl border border-outline-variant/35 bg-surface-container-low px-3 py-2 text-xs text-on-surface"
          >
            <option value="high">Confidence: High</option>
            <option value="medium">Confidence: Medium</option>
            <option value="low">Confidence: Low</option>
          </select>
          <input
            type="datetime-local"
            value={windowStart}
            onChange={(e) => setWindowStart(e.target.value)}
            aria-label="Window start"
            className="rounded-xl border border-outline-variant/35 bg-surface-container-low px-3 py-2 text-xs text-on-surface"
          />
          <input
            type="datetime-local"
            value={windowEnd}
            onChange={(e) => setWindowEnd(e.target.value)}
            aria-label="Window end"
            className="rounded-xl border border-outline-variant/35 bg-surface-container-low px-3 py-2 text-xs text-on-surface"
          />
          <input
            type="text"
            placeholder="Notes (optional)"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="md:col-span-2 rounded-xl border border-outline-variant/35 bg-surface-container-low px-3 py-2 text-xs text-on-surface"
          />
          <div className="md:col-span-2 flex items-center gap-3">
            <button
              type="button"
              disabled={busy || !name.trim() || !windowStart || !windowEnd}
              onClick={() => void submit()}
              className="rounded-xl bg-primary px-4 py-2 text-xs font-bold text-on-primary disabled:opacity-50"
            >
              {busy ? "Saving..." : "Record Readiness Window"}
            </button>
            {message && <span className="text-xs font-medium text-primary">{message}</span>}
          </div>
        </div>
      )}
    </div>
  );
}
