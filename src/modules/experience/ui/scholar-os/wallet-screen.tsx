"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, type FormEvent } from "react";

import { PAYOUT_METHODS, type PayoutMethod } from "@/src/modules/payouts/domain/payout-types";

import { useScholarOsChrome } from "./scholar-os-chrome";
import type {
  ScholarOsLedgerRow,
  ScholarOsPayoutRow,
  ScholarOsWalletLabels,
} from "./types";
import { downloadWalletLedgerCsv, downloadWalletStatementHtml } from "./wallet-export";

type LedgerFilter = "ALL" | "settled" | "pending";

type DecisionStatus = "approved" | "paid" | "rejected";

const STATUS_TONE: Record<ScholarOsPayoutRow["status"], string> = {
  requested: "bg-tertiary/15 text-tertiary",
  approved: "bg-primary/15 text-primary",
  paid: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400",
  rejected: "bg-error/15 text-error",
};

const DECISION_ORDER: DecisionStatus[] = ["approved", "paid", "rejected"];

/**
 * The okhor-new `WalletPayoutsScreen`, ported into Scholar OS with real BDT ledger rows, a working
 * withdrawal-request form (bKash / Nagad / BEFTN) that posts to the payouts API, the caller's payout
 * request list, administrator decision controls, and formula-injection-safe CSV/HTML exports.
 */
export function ScholarOsWalletScreen({
  labels,
  viewerName,
  availableBdt,
  pendingBdt,
  totalBdt,
  entries,
  requests,
  canRequest,
  canDecide,
}: {
  labels: ScholarOsWalletLabels;
  viewerName: string;
  availableBdt: number;
  pendingBdt: number;
  totalBdt: number;
  entries: ScholarOsLedgerRow[];
  requests: ScholarOsPayoutRow[];
  canRequest: boolean;
  canDecide: boolean;
}) {
  const router = useRouter();
  const { showToast } = useScholarOsChrome();
  const [filter, setFilter] = useState<LedgerFilter>("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<PayoutMethod>("bkash");
  const [accountReference, setAccountReference] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [decidingId, setDecidingId] = useState<string | null>(null);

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

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const parsed = Number(amount);

    if (!Number.isInteger(parsed) || parsed <= 0) {
      showToast(labels.invalidAmount, "warning");
      return;
    }

    if (!accountReference.trim()) {
      showToast(labels.invalidAccount, "warning");
      return;
    }

    setSubmitting(true);

    try {
      const response = await fetch("/api/payouts", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ amount: parsed, method, accountReference: accountReference.trim() }),
      });

      if (!response.ok) {
        showToast(labels.requestErrorToast, "warning");
        return;
      }

      showToast(labels.requestSuccessToast, "success");
      setAmount("");
      setAccountReference("");
      router.refresh();
    } catch {
      showToast(labels.requestErrorToast, "warning");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDecision(id: string, status: DecisionStatus) {
    setDecidingId(id);

    try {
      const response = await fetch(`/api/payouts/${id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ status }),
      });

      if (!response.ok) {
        showToast(labels.decideErrorToast, "warning");
        return;
      }

      showToast(labels.decideSuccessToast, "success");
      router.refresh();
    } catch {
      showToast(labels.decideErrorToast, "warning");
    } finally {
      setDecidingId(null);
    }
  }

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

      {/* Withdrawal Request */}
      <section className="p-5 sm:p-6 rounded-2xl bg-surface-container border border-outline-variant/20 mb-6">
        <div className="mb-4">
          <h2 className="font-headline font-bold text-base text-on-surface">{labels.withdrawTitle}</h2>
          <p className="text-xs text-on-surface-variant mt-1">{labels.withdrawSubtitle}</p>
        </div>

        {canRequest ? (
          <form onSubmit={handleSubmit} className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
            <div className="md:col-span-3">
              <label
                htmlFor="payout-amount"
                className="block text-[11px] font-bold uppercase tracking-wider text-on-surface-variant mb-1.5"
              >
                {labels.amountLabel}
              </label>
              <input
                id="payout-amount"
                type="text"
                inputMode="numeric"
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
                placeholder={labels.amountPlaceholder}
                className="w-full bg-surface-container-low border border-outline-variant/25 rounded-xl px-3 py-2 text-sm text-on-surface placeholder:text-outline focus:outline-none focus:border-primary"
              />
            </div>

            <div className="md:col-span-4">
              <span className="block text-[11px] font-bold uppercase tracking-wider text-on-surface-variant mb-1.5">
                {labels.methodLabel}
              </span>
              <div className="flex items-center gap-2">
                {PAYOUT_METHODS.map((option) => (
                  <button
                    key={option}
                    type="button"
                    onClick={() => setMethod(option)}
                    aria-pressed={method === option}
                    className={`px-3 py-2 rounded-xl text-xs font-bold border transition-colors ${
                      method === option
                        ? "bg-primary text-on-primary-container border-primary"
                        : "bg-surface-container-low text-on-surface-variant border-outline-variant/25 hover:text-on-surface"
                    }`}
                  >
                    {labels.methodLabels[option]}
                  </button>
                ))}
              </div>
            </div>

            <div className="md:col-span-3">
              <label
                htmlFor="payout-account"
                className="block text-[11px] font-bold uppercase tracking-wider text-on-surface-variant mb-1.5"
              >
                {labels.accountLabel}
              </label>
              <input
                id="payout-account"
                type="text"
                value={accountReference}
                onChange={(event) => setAccountReference(event.target.value)}
                placeholder={labels.accountPlaceholder}
                className="w-full bg-surface-container-low border border-outline-variant/25 rounded-xl px-3 py-2 text-sm text-on-surface placeholder:text-outline focus:outline-none focus:border-primary"
              />
            </div>

            <div className="md:col-span-2">
              <button
                type="submit"
                disabled={submitting}
                className="w-full px-4 py-2.5 rounded-xl bg-gradient-to-br from-primary-container to-primary text-on-primary-container text-xs font-bold shadow-md shadow-primary/15 hover:opacity-95 transition-all disabled:opacity-60 disabled:cursor-not-allowed flex items-center justify-center gap-1.5"
              >
                <span className="material-symbols-outlined text-base">send</span>
                <span>{submitting ? labels.submitting : labels.submitRequest}</span>
              </button>
            </div>
          </form>
        ) : (
          <p className="text-xs text-on-surface-variant">{labels.withdrawUnavailable}</p>
        )}
      </section>

      {/* Payout Requests */}
      <section className="p-5 sm:p-6 rounded-2xl bg-surface-container border border-outline-variant/20 mb-6">
        <h2 className="font-headline font-bold text-base text-on-surface mb-4">
          {labels.requestsTitle}
        </h2>

        {requests.length === 0 ? (
          <p className="text-sm text-on-surface-variant py-2">{labels.emptyRequests}</p>
        ) : (
          <div className="divide-y divide-outline-variant/15">
            {requests.map((request) => (
              <div
                key={request.id}
                className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div>
                  <p className="text-sm font-semibold text-on-surface">
                    {labels.methodLabels[request.method]} · {request.accountReference}
                  </p>
                  <p className="text-xs text-on-surface-variant">
                    {labels.statusLabels[request.status]} · {request.requestedAt.slice(0, 10)}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-headline font-extrabold text-sm text-on-surface">
                    ৳{request.amount.toLocaleString("en-US")}
                  </span>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${STATUS_TONE[request.status]}`}
                  >
                    {labels.statusLabels[request.status]}
                  </span>
                  {canDecide ? (
                    <div className="flex items-center gap-1.5">
                      {DECISION_ORDER.map((status) => (
                        <button
                          key={status}
                          type="button"
                          disabled={decidingId === request.id || request.status === status}
                          onClick={() => handleDecision(request.id, status)}
                          className="px-2.5 py-1 rounded-lg bg-surface-container-high border border-outline-variant/25 text-[11px] font-bold text-on-surface-variant hover:text-on-surface hover:border-primary transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                          {status === "approved"
                            ? labels.decideApprove
                            : status === "paid"
                              ? labels.decidePaid
                              : labels.decideReject}
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        )}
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
