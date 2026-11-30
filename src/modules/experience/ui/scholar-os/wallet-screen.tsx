"use client";

import { useMemo, useState } from "react";

import { useScholarOsChrome } from "./scholar-os-chrome";
import type { ScholarOsLedgerRow, ScholarOsWalletLabels } from "./types";
import { downloadWalletLedgerCsv, downloadWalletStatementHtml } from "./wallet-export";

type LedgerFilter = "ALL" | "settled" | "pending";

/**
 * The okhor-new `WalletPayoutsScreen`, ported into Scholar OS with real ledger rows (BDT),
 * Bangladesh-first disbursement method preview, and formula-injection-safe CSV/HTML exports.
 */
export function ScholarOsWalletScreen({
  labels,
  viewerName,
  availableBdt,
  pendingBdt,
  totalBdt,
  entries,
}: {
  labels: ScholarOsWalletLabels;
  viewerName: string;
  availableBdt: number;
  pendingBdt: number;
  totalBdt: number;
  entries: ScholarOsLedgerRow[];
}) {
  const { showToast } = useScholarOsChrome();
  const [filter, setFilter] = useState<LedgerFilter>("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedRail, setSelectedRail] = useState<"mfs" | "bank">("mfs");

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    return entries.filter((row) => {
      if (filter !== "ALL" && row.status !== filter) {
        return false;
      }

      if (!q) {
        return true;
      }

      return (
        row.label.toLowerCase().includes(q) ||
        row.source.toLowerCase().includes(q) ||
        row.status.toLowerCase().includes(q)
      );
    });
  }, [entries, filter, searchQuery]);

  return (
    <>
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-6">
        <div>
          <span className="text-[11px] font-bold uppercase tracking-widest text-primary">
            {labels.eyebrow}
          </span>
          <h1 className="font-headline text-2xl sm:text-3xl font-extrabold tracking-tight text-on-surface mt-0.5">
            {labels.title}
          </h1>
          <p className="text-sm text-on-surface-variant mt-1">{labels.lead}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              downloadWalletLedgerCsv(filteredEntries, viewerName);
              showToast(labels.exportedCsvToast, "success");
            }}
            className="px-3.5 py-2.5 rounded-xl bg-surface-container-high border border-outline-variant/25 text-xs font-bold text-on-surface hover:border-primary transition-colors flex items-center gap-1.5"
          >
            <span className="material-symbols-outlined text-base">table_view</span>
            <span>{labels.exportCsv}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              downloadWalletStatementHtml({
                viewerName,
                availableBdt,
                pendingBdt,
                totalBdt,
                rows: filteredEntries,
              });
              showToast(labels.exportedHtmlToast, "success");
            }}
            className="px-4 py-2.5 rounded-xl bg-gradient-to-br from-primary-container to-primary text-on-primary-container text-xs font-bold shadow-md shadow-primary/15 hover:opacity-95 transition-all flex items-center gap-1.5"
          >
            <span className="material-symbols-outlined text-base">receipt_long</span>
            <span>{labels.exportStatement}</span>
          </button>
        </div>
      </div>

      {/* 3 Bento Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5 mb-6">
        <div className="p-5 sm:p-6 rounded-2xl bg-surface-container border border-primary/25">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">
              {labels.available}
            </span>
            <span className="material-symbols-outlined text-primary">account_balance_wallet</span>
          </div>
          <div className="font-headline text-3xl font-extrabold text-on-surface">
            ৳{availableBdt.toLocaleString("en-US")}
          </div>
        </div>

        <div className="p-5 sm:p-6 rounded-2xl bg-surface-container border border-outline-variant/20">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">
              {labels.pending}
            </span>
            <span className="material-symbols-outlined text-tertiary">hourglass_top</span>
          </div>
          <div className="font-headline text-3xl font-extrabold text-on-surface">
            ৳{pendingBdt.toLocaleString("en-US")}
          </div>
        </div>

        <div className="p-5 sm:p-6 rounded-2xl bg-surface-container border border-outline-variant/20">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">
              {labels.lifetime}
            </span>
            <span className="material-symbols-outlined text-emerald-700 dark:text-emerald-400">payments</span>
          </div>
          <div className="font-headline text-3xl font-extrabold text-on-surface">
            ৳{totalBdt.toLocaleString("en-US")}
          </div>
        </div>
      </div>

      {/* Disbursement Rail Readiness */}
      <section className="p-5 sm:p-6 rounded-2xl bg-surface-container border border-outline-variant/20 mb-6">
        <h2 className="font-headline font-bold text-base text-on-surface mb-3">
          {labels.payoutRailTitle}
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
          <button
            type="button"
            onClick={() => setSelectedRail("mfs")}
            className={`p-3.5 rounded-xl border text-left flex items-center gap-3 transition-colors ${
              selectedRail === "mfs"
                ? "bg-primary/10 border-primary/40 text-on-surface"
                : "bg-surface-container-low border-outline-variant/20 text-on-surface-variant"
            }`}
          >
            <span className="material-symbols-outlined text-primary">smartphone</span>
            <div>
              <div className="text-xs font-bold">bKash / Nagad (MFS)</div>
              <div className="text-[11px] text-on-surface-variant">Bangladesh mobile settlement</div>
            </div>
          </button>
          <button
            type="button"
            onClick={() => setSelectedRail("bank")}
            className={`p-3.5 rounded-xl border text-left flex items-center gap-3 transition-colors ${
              selectedRail === "bank"
                ? "bg-primary/10 border-primary/40 text-on-surface"
                : "bg-surface-container-low border-outline-variant/20 text-on-surface-variant"
            }`}
          >
            <span className="material-symbols-outlined text-primary">account_balance</span>
            <div>
              <div className="text-xs font-bold">BEFTN / Bank Transfer</div>
              <div className="text-[11px] text-on-surface-variant">Local & institutional bank rail</div>
            </div>
          </button>
        </div>
        <p className="text-xs text-on-surface-variant">{labels.payoutRailNotice}</p>
      </section>

      {/* Settlement Ledger */}
      <section className="p-5 sm:p-6 rounded-2xl bg-surface-container border border-outline-variant/20">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
          <h2 className="font-headline font-bold text-base text-on-surface">
            {labels.ledgerTitle}
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="search"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder={labels.searchPlaceholder}
              className="bg-surface-container-low border border-outline-variant/25 rounded-xl px-3 py-1.5 text-xs text-on-surface placeholder:text-outline focus:outline-none focus:border-primary"
            />
            {(
              [
                ["ALL", labels.filterAll],
                ["settled", labels.filterSettled],
                ["pending", labels.filterPending],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                onClick={() => setFilter(value)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                  filter === value
                    ? "bg-primary text-on-primary-container"
                    : "bg-surface-container-high text-on-surface-variant hover:text-on-surface"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {filteredEntries.length === 0 ? (
          <p className="text-sm text-on-surface-variant py-6 text-center">{labels.emptyLedger}</p>
        ) : (
          <div className="divide-y divide-outline-variant/15">
            {filteredEntries.map((row) => (
              <div
                key={row.id}
                className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              >
                <div>
                  <p className="text-sm font-semibold text-on-surface">{row.label}</p>
                  <p className="text-xs text-on-surface-variant">
                    {row.source} · {row.recordedAt.slice(0, 10)}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                      row.status === "settled"
                        ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
                        : "bg-tertiary/15 text-tertiary"
                    }`}
                  >
                    {row.status === "settled" ? labels.filterSettled : labels.filterPending}
                  </span>
                  <span className="font-headline font-extrabold text-sm text-on-surface">
                    ৳{row.amount.toLocaleString("en-US")}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </>
  );
}
