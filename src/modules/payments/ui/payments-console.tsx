"use client";

import { useRouter } from "next/navigation";
import React, { useState } from "react";

import {
  REVENUE_SOURCES,
  type RevenueEntry,
  type RevenueSource,
  type RevenueStatus,
} from "@/src/modules/payments/domain/payment-types";
import { formatTaka, revenueSourceLabel } from "@/src/modules/payments/ui/payment-format";

type StatusTone = "neutral" | "success" | "error";

/**
 * The `/admin/payments` console, aligned to the Stitch "Payments & Revenue" screen: a record form
 * over a ledger of revenue entries, each with a settle control. It is a `"use client"` leaf holding
 * the form's local state and posting to `POST`/`PATCH /api/payments`; the server page renders it with
 * the entries it read (`payments-slice.md` §7, §8).
 */
export function PaymentsConsole({ entries }: { entries: RevenueEntry[] }) {
  const router = useRouter();
  const [label, setLabel] = useState("");
  const [source, setSource] = useState<RevenueSource>("subscription");
  const [amount, setAmount] = useState("");
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | undefined>(undefined);
  const [statusTone, setStatusTone] = useState<StatusTone>("neutral");
  const [statusMessage, setStatusMessage] = useState(
    "Record revenue as it is booked, then settle each entry once the funds clear.",
  );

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
        throw new Error(payload.error?.message || "Could not record the entry.");
      }

      setStatusTone("success");
      setStatusMessage("Entry recorded as pending. Settle it once the funds clear.");
      setLabel("");
      setAmount("");
      router.refresh();
    } catch (error) {
      setStatusTone("error");
      setStatusMessage(error instanceof Error ? error.message : "Could not record the entry.");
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
        throw new Error(payload.error?.message || "Could not update the entry.");
      }

      setStatusTone("success");
      setStatusMessage(
        next === "settled" ? `Settled ${entry.label}.` : `Reopened ${entry.label}.`,
      );
      router.refresh();
    } catch (error) {
      setStatusTone("error");
      setStatusMessage(error instanceof Error ? error.message : "Could not update the entry.");
    } finally {
      setBusyId(undefined);
    }
  }

  return (
    <div className="payments-console">
      <form className="payments-form" onSubmit={handleRecord}>
        <label className="payments-form__field">
          <span className="payments-form__label">Entry label</span>
          <input
            name="payments-label"
            onChange={(event) => setLabel(event.target.value)}
            placeholder="March subscriptions"
            value={label}
          />
        </label>

        <label className="payments-form__field">
          <span className="payments-form__label">Revenue stream</span>
          <select
            name="payments-source"
            onChange={(event) => setSource(event.target.value as RevenueSource)}
            value={source}
          >
            {REVENUE_SOURCES.map((option) => (
              <option key={option} value={option}>
                {revenueSourceLabel(option)}
              </option>
            ))}
          </select>
        </label>

        <label className="payments-form__field">
          <span className="payments-form__label">Amount (৳)</span>
          <input
            min="1"
            name="payments-amount"
            onChange={(event) => setAmount(event.target.value)}
            placeholder="5000"
            type="number"
            value={amount}
          />
        </label>

        <div className="payments-form__actions">
          <button className="button button--primary" disabled={saving} type="submit">
            {saving ? "Recording..." : "Record entry"}
          </button>
          <span className="payments-form__note">A new entry starts as pending.</span>
        </div>
      </form>

      <p
        className={`auth-status auth-status--${statusTone}`}
        role={statusTone === "error" ? "alert" : "status"}
      >
        {statusMessage}
      </p>

      <section aria-label="Revenue ledger" className="payments-ledger">
        <h2 className="topic-section__heading">Ledger</h2>
        {entries.length === 0 ? (
          <p className="payments-empty">No revenue recorded yet. Record the first entry above.</p>
        ) : (
          <div className="roster-scroll">
            <table className="roster-table">
              <thead>
                <tr>
                  <th scope="col">Entry</th>
                  <th scope="col">Stream</th>
                  <th scope="col">Amount</th>
                  <th scope="col">Status</th>
                  <th scope="col">Recorded</th>
                  <th scope="col" className="roster-table__actions">
                    Actions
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
                      <td className="roster-table__muted">{revenueSourceLabel(entry.source)}</td>
                      <td className="roster-table__muted">{formatTaka(entry.amount)}</td>
                      <td>
                        <span className={settled ? "chip chip--accent" : "chip chip--outline"}>
                          {settled ? "Settled" : "Pending"}
                        </span>
                      </td>
                      <td className="roster-table__muted">{entry.recordedAt.slice(0, 10)}</td>
                      <td className="roster-table__actions">
                        <button
                          aria-label={`${settled ? "Reopen" : "Settle"} ${entry.label}`}
                          className="button button--ghost"
                          disabled={busyId === entry.id}
                          onClick={() => handleSettle(entry)}
                          type="button"
                        >
                          {settled ? "Reopen" : "Settle"}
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
