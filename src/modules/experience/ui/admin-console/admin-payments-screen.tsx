"use client";

import { useState } from "react";

import { useScholarOsChrome } from "../scholar-os/scholar-os-chrome";
import type { ScholarOsLedgerRow } from "../scholar-os/types";
import { downloadWalletLedgerCsv, downloadWalletStatementHtml } from "../scholar-os/wallet-export";

export function AdminPaymentsConsoleScreen({
  initialEntries,
  scholars,
  viewerName,
}: {
  initialEntries: ScholarOsLedgerRow[];
  scholars: { id: string; name: string }[];
  viewerName: string;
}) {
  const { showToast } = useScholarOsChrome();
  const [entries, setEntries] = useState(initialEntries);
  const [label, setLabel] = useState("");
  const [source, setSource] = useState<"subscription" | "episode" | "sponsorship" | "licensing">(
    "licensing",
  );
  const [amount, setAmount] = useState("");
  const [attributedScholarId, setAttributedScholarId] = useState("");
  const [saving, setSaving] = useState(false);

  const scholarNameById = new Map(scholars.map((scholar) => [scholar.id, scholar.name]));

  const settledBdt = entries
    .filter((row) => row.status === "settled")
    .reduce((sum, row) => sum + row.amount, 0);
  const pendingBdt = entries
    .filter((row) => row.status === "pending")
    .reduce((sum, row) => sum + row.amount, 0);

  async function handleRecord(event: React.FormEvent) {
    event.preventDefault();
    const numeric = Number.parseInt(amount, 10);

    if (!label.trim() || !Number.isFinite(numeric) || numeric <= 0) {
      showToast("Enter a valid description and positive BDT amount.", "warning");
      return;
    }

    setSaving(true);
    try {
      const response = await fetch("/api/payments", {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          label: label.trim(),
          source,
          amount: numeric,
          attributedScholarId: attributedScholarId || undefined,
        }),
      });

      if (!response.ok) {
        showToast("Could not record revenue entry.", "warning");
        return;
      }

      const payload = (await response.json()) as { entry?: ScholarOsLedgerRow };
      if (payload.entry) {
        const entry = payload.entry;
        setEntries((prev) => [
          {
            ...entry,
            attributedScholarName: attributedScholarId
              ? scholarNameById.get(attributedScholarId)
              : undefined,
          },
          ...prev,
        ]);
      }
      setLabel("");
      setAmount("");
      setAttributedScholarId("");
      showToast("Recorded new revenue ledger entry.", "success");
    } catch {
      showToast("Network error while recording revenue entry.", "warning");
    } finally {
      setSaving(false);
    }
  }

  const [busyId, setBusyId] = useState<string | null>(null);

  async function toggleStatus(row: ScholarOsLedgerRow) {
    if (busyId === row.id) {
      return;
    }

    const nextStatus = row.status === "settled" ? "pending" : "settled";
    setBusyId(row.id);
    try {
      const response = await fetch("/api/payments", {
        method: "PATCH",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id: row.id, status: nextStatus }),
      });

      if (!response.ok) {
        showToast("Could not update settlement status.", "warning");
        return;
      }

      setEntries((prev) =>
        prev.map((item) => (item.id === row.id ? { ...item, status: nextStatus } : item)),
      );
      showToast(`Marked "${row.label}" as ${nextStatus}.`, "success");
    } catch {
      showToast("Network error while updating ledger entry.", "warning");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <>
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-6">
        <div>
          <span className="text-[11px] font-bold uppercase tracking-widest text-primary">
            Financial Operations
          </span>
          <h1 className="font-headline text-2xl sm:text-3xl font-extrabold tracking-tight text-on-surface mt-0.5">
            Payments & Revenue Ledger
          </h1>
          <p className="text-sm text-on-surface-variant mt-1">
            Record institutional licensing, sponsorship, and subscription inflows in BDT (৳).
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              downloadWalletLedgerCsv(entries, viewerName);
              showToast("Exported BDT ledger CSV.", "success");
            }}
            className="px-3.5 py-2 rounded-xl bg-surface-container border border-outline-variant/25 text-xs font-bold text-on-surface hover:border-primary"
          >
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => {
              downloadWalletStatementHtml({
                viewerName,
                availableBdt: settledBdt,
                pendingBdt,
                totalBdt: settledBdt + pendingBdt,
                rows: entries,
              });
              showToast("Exported printable statement.", "success");
            }}
            className="px-3.5 py-2 rounded-xl bg-primary text-on-primary-container text-xs font-bold"
          >
            Statement
          </button>
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
        <div className="p-5 rounded-2xl bg-surface-container border border-primary/25">
          <div className="text-xs font-bold uppercase text-on-surface-variant">Settled Inflows</div>
          <div className="font-headline text-3xl font-extrabold text-on-surface mt-1">
            ৳{settledBdt.toLocaleString("en-US")}
          </div>
        </div>
        <div className="p-5 rounded-2xl bg-surface-container border border-outline-variant/20">
          <div className="text-xs font-bold uppercase text-on-surface-variant">Pending Clearance</div>
          <div className="font-headline text-3xl font-extrabold text-on-surface mt-1">
            ৳{pendingBdt.toLocaleString("en-US")}
          </div>
        </div>
        <div className="p-5 rounded-2xl bg-surface-container border border-outline-variant/20">
          <div className="text-xs font-bold uppercase text-on-surface-variant">Total Entries</div>
          <div className="font-headline text-3xl font-extrabold text-on-surface mt-1">
            {entries.length}
          </div>
        </div>
      </div>

      {/* Record Inflow Form */}
      <form
        onSubmit={(event) => void handleRecord(event)}
        className="p-5 rounded-2xl bg-surface-container border border-outline-variant/20 mb-6 grid grid-cols-1 md:grid-cols-12 gap-3"
      >
        <input
          type="text"
          value={label}
          onChange={(event) => setLabel(event.target.value)}
          placeholder="Entry label (e.g. BUET Department License)"
          className="md:col-span-4 bg-surface-container-low border border-outline-variant/25 rounded-xl px-3.5 py-2 text-sm text-on-surface placeholder:text-outline focus:outline-none focus:border-primary"
        />
        <select
          value={source}
          onChange={(event) =>
            setSource(
              event.target.value as "subscription" | "episode" | "sponsorship" | "licensing",
            )
          }
          aria-label="Revenue source"
          className="md:col-span-2 bg-surface-container-low border border-outline-variant/25 rounded-xl px-3 py-2 text-xs font-semibold text-on-surface"
        >
          <option value="licensing">Licensing</option>
          <option value="subscription">Subscription</option>
          <option value="sponsorship">Sponsorship</option>
          <option value="episode">Episode</option>
        </select>
        <select
          value={attributedScholarId}
          onChange={(event) => setAttributedScholarId(event.target.value)}
          aria-label="Attribute to scholar channel"
          className="md:col-span-2 bg-surface-container-low border border-outline-variant/25 rounded-xl px-3 py-2 text-xs font-semibold text-on-surface"
        >
          <option value="">Unattributed (platform)</option>
          {scholars.map((scholar) => (
            <option key={scholar.id} value={scholar.id}>
              {scholar.name}
            </option>
          ))}
        </select>
        <input
          type="number"
          min={1}
          value={amount}
          onChange={(event) => setAmount(event.target.value)}
          placeholder="Amount (BDT)"
          className="md:col-span-2 bg-surface-container-low border border-outline-variant/25 rounded-xl px-3.5 py-2 text-sm text-on-surface placeholder:text-outline focus:outline-none focus:border-primary"
        />
        <button
          type="submit"
          disabled={saving}
          className="md:col-span-2 py-2 px-4 rounded-xl bg-gradient-to-br from-primary-container to-primary text-on-primary-container text-xs font-bold disabled:opacity-50"
        >
          {saving ? "Saving…" : "Record Entry"}
        </button>
      </form>

      {/* Ledger Table */}
      <section className="rounded-2xl bg-surface-container border border-outline-variant/20 divide-y divide-outline-variant/15">
        {entries.length === 0 ? (
          <p className="p-8 text-center text-sm text-on-surface-variant">
            No revenue entries recorded yet.
          </p>
        ) : (
          entries.map((row) => (
            <div
              key={row.id}
              className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div>
                <div className="font-semibold text-sm text-on-surface">{row.label}</div>
                <div className="text-xs text-on-surface-variant">
                  {row.source} · {row.recordedAt.slice(0, 10)}
                  {row.attributedScholarName ? ` · attributed to ${row.attributedScholarName}` : ""}
                </div>
              </div>
              <div className="flex items-center gap-3">
                <span className="font-headline font-extrabold text-sm text-on-surface">
                  ৳{row.amount.toLocaleString("en-US")}
                </span>
                <button
                  type="button"
                  disabled={busyId === row.id}
                  onClick={() => void toggleStatus(row)}
                  className={`px-3 py-1 rounded-full text-[11px] font-bold disabled:opacity-50 ${
                    row.status === "settled"
                      ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
                      : "bg-tertiary/15 text-tertiary"
                  }`}
                >
                  {busyId === row.id
                    ? "Updating…"
                    : row.status === "settled"
                      ? "Settled (Reopen)"
                      : "Pending (Settle)"}
                </button>
              </div>
            </div>
          ))
        )}
      </section>
    </>
  );
}
