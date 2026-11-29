"use client";

import { useRouter } from "next/navigation";
import React, { useState } from "react";

import type { Locale } from "@/src/modules/experience/i18n/locale";
import {
  REVENUE_SOURCES,
  type RevenueEntry,
  type RevenueSource,
  type RevenueStatus,
} from "@/src/modules/payments/domain/payment-types";
import { formatTaka, revenueSourceLabel } from "@/src/modules/payments/ui/payment-format";

type StatusTone = "neutral" | "success" | "error";

/** The resolved copy the payments console renders. Built by the server page. */
export type PaymentsConsoleLabels = {
  statusReady: string;
  errorRecord: string;
  recorded: string;
  errorUpdate: string;
  settled: string;
  reopened: string;
  fieldLabel: string;
  labelPlaceholder: string;
  fieldSource: string;
  fieldAmount: string;
  amountPlaceholder: string;
  recording: string;
  recordEntry: string;
  note: string;
  ledgerAria: string;
  ledgerTitle: string;
  empty: string;
  colEntry: string;
  colStream: string;
  colAmount: string;
  colStatus: string;
  colRecorded: string;
  colActions: string;
  settledChip: string;
  pendingChip: string;
  actionReopen: string;
  actionSettle: string;
};

/** The English fallback, so the console still renders for consumers that pass no `labels`. */
const DEFAULT_LABELS: PaymentsConsoleLabels = {
  statusReady: "Record revenue as it is booked, then settle each entry once the funds clear.",
  errorRecord: "Could not record the entry.",
  recorded: "Entry recorded as pending. Settle it once the funds clear.",
  errorUpdate: "Could not update the entry.",
  settled: "Settled {label}.",
  reopened: "Reopened {label}.",
  fieldLabel: "Entry label",
  labelPlaceholder: "March subscriptions",
  fieldSource: "Revenue stream",
  fieldAmount: "Amount (৳)",
  amountPlaceholder: "5000",
  recording: "Recording...",
  recordEntry: "Record entry",
  note: "A new entry starts as pending.",
  ledgerAria: "Revenue ledger",
  ledgerTitle: "Ledger",
  empty: "No revenue recorded yet. Record the first entry above.",
  colEntry: "Entry",
  colStream: "Stream",
  colAmount: "Amount",
  colStatus: "Status",
  colRecorded: "Recorded",
  colActions: "Actions",
  settledChip: "Settled",
  pendingChip: "Pending",
  actionReopen: "Reopen",
  actionSettle: "Settle",
};

/**
 * The `/admin/payments` console, aligned to the Stitch "Payments & Revenue" screen: a record form
 * over a ledger of revenue entries, each with a settle control. It is a `"use client"` leaf holding
 * the form's local state and posting to `POST`/`PATCH /api/payments`; the server page renders it with
 * the entries it read (`payments-slice.md` §7, §8).
 *
 * `labels` is optional: the `/admin` consumer resolves the catalog server-side, but the console keeps
 * an English fallback so it stays self-contained where no copy is passed (`ADR-002`).
 */
export function PaymentsConsole({
  entries,
  labels = DEFAULT_LABELS,
  locale = "en",
}: {
  entries: RevenueEntry[];
  labels?: PaymentsConsoleLabels;
  locale?: Locale;
}) {
  const router = useRouter();
  const [label, setLabel] = useState("");
  const [source, setSource] = useState<RevenueSource>("subscription");
  const [amount, setAmount] = useState("");
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | undefined>(undefined);
  const [statusTone, setStatusTone] = useState<StatusTone>("neutral");
  const [statusMessage, setStatusMessage] = useState(labels.statusReady);

  async function handleRecord(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);

    try {
      const response = await fetch("/api/payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ label, source, amount: Number(amount) }),
      });

      if (!response.ok) {
        const payload = (await response.json()) as { error?: { message?: string } };
        throw new Error(payload.error?.message || labels.errorRecord);
      }

      setStatusTone("success");
      setStatusMessage(labels.recorded);
      setLabel("");
      setAmount("");
      router.refresh();
    } catch (error) {
      setStatusTone("error");
      setStatusMessage(error instanceof Error ? error.message : labels.errorRecord);
    } finally {
      setSaving(false);
    }
  }

  async function handleSettle(entry: RevenueEntry) {
    const next: RevenueStatus = entry.status === "settled" ? "pending" : "settled";
    setBusyId(entry.id);

    try {
      const response = await fetch("/api/payments", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ id: entry.id, status: next }),
      });

      if (!response.ok) {
        const payload = (await response.json()) as { error?: { message?: string } };
        throw new Error(payload.error?.message || labels.errorUpdate);
      }

      setStatusTone("success");
      setStatusMessage(
        next === "settled"
          ? labels.settled.replace("{label}", entry.label)
          : labels.reopened.replace("{label}", entry.label),
      );
      router.refresh();
    } catch (error) {
      setStatusTone("error");
      setStatusMessage(error instanceof Error ? error.message : labels.errorUpdate);
    } finally {
      setBusyId(undefined);
    }
  }

  return (
    <div className="payments-console">
      <form className="payments-form" onSubmit={handleRecord}>
        <label className="payments-form__field">
          <span className="payments-form__label">{labels.fieldLabel}</span>
          <input
            name="payments-label"
            onChange={(event) => setLabel(event.target.value)}
            placeholder={labels.labelPlaceholder}
            value={label}
          />
        </label>

        <label className="payments-form__field">
          <span className="payments-form__label">{labels.fieldSource}</span>
          <select
            name="payments-source"
            onChange={(event) => setSource(event.target.value as RevenueSource)}
            value={source}
          >
            {REVENUE_SOURCES.map((option) => (
              <option key={option} value={option}>
                {revenueSourceLabel(option, locale)}
              </option>
            ))}
          </select>
        </label>

        <label className="payments-form__field">
          <span className="payments-form__label">{labels.fieldAmount}</span>
          <input
            min="1"
            name="payments-amount"
            onChange={(event) => setAmount(event.target.value)}
            placeholder={labels.amountPlaceholder}
            type="number"
            value={amount}
          />
        </label>

        <div className="payments-form__actions">
          <button className="button button--primary" disabled={saving} type="submit">
            {saving ? labels.recording : labels.recordEntry}
          </button>
          <span className="payments-form__note">{labels.note}</span>
        </div>
      </form>

      <p
        className={`auth-status auth-status--${statusTone}`}
        role={statusTone === "error" ? "alert" : "status"}
      >
        {statusMessage}
      </p>

      <section aria-label={labels.ledgerAria} className="payments-ledger">
        <h2 className="topic-section__heading">{labels.ledgerTitle}</h2>
        {entries.length === 0 ? (
          <p className="payments-empty">{labels.empty}</p>
        ) : (
          <div className="roster-scroll">
            <table className="roster-table">
              <thead>
                <tr>
                  <th scope="col">{labels.colEntry}</th>
                  <th scope="col">{labels.colStream}</th>
                  <th scope="col">{labels.colAmount}</th>
                  <th scope="col">{labels.colStatus}</th>
                  <th scope="col">{labels.colRecorded}</th>
                  <th scope="col" className="roster-table__actions">
                    {labels.colActions}
                  </th>
                </tr>
              </thead>
              <tbody>
                {entries.map((entry) => {
                  const settled = entry.status === "settled";

                  return (
                    <tr key={entry.id}>
                      <td>
                        <span className="roster-table__name">{entry.label}</span>
                      </td>
                      <td className="roster-table__muted">{revenueSourceLabel(entry.source, locale)}</td>
                      <td className="roster-table__muted">{formatTaka(entry.amount, locale)}</td>
                      <td>
                        <span className={settled ? "chip chip--accent" : "chip chip--outline"}>
                          {settled ? labels.settledChip : labels.pendingChip}
                        </span>
                      </td>
                      <td className="roster-table__muted">{entry.recordedAt.slice(0, 10)}</td>
                      <td className="roster-table__actions">
                        <button
                          aria-label={`${settled ? labels.actionReopen : labels.actionSettle} ${entry.label}`}
                          className="button button--ghost"
                          disabled={busyId === entry.id}
                          onClick={() => handleSettle(entry)}
                          type="button"
                        >
                          {settled ? labels.actionReopen : labels.actionSettle}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
