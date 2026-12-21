"use client";

import { useRouter } from "next/navigation";
import React, { useState } from "react";

import { fetchWithStaffSession } from "@/src/modules/identity/client/session-client";
import type { MembershipPayment } from "@/src/modules/membership/domain/membership-types";

type StatusTone = "neutral" | "success" | "error";

/** The resolved copy the membership-payments console renders. Built by the server page. */
export type MembershipPaymentsConsoleLabels = {
  statusReady: string;
  refunded: string;
  errorRefund: string;
  reasonPrompt: string;
  ledgerAria: string;
  ledgerTitle: string;
  empty: string;
  colDate: string;
  colMember: string;
  colPlan: string;
  colAmount: string;
  colStatus: string;
  colReference: string;
  colTrxId: string;
  colActions: string;
  actionRefund: string;
  refunding: string;
};

/** English fallbacks, so the console stays self-contained where no copy is threaded through. */
const DEFAULT_LABELS: MembershipPaymentsConsoleLabels = {
  statusReady: "Review membership payments and refund a confirmed payment deliberately.",
  refunded: "Payment refunded.",
  errorRefund: "Could not refund the payment.",
  reasonPrompt: "Refund reason",
  ledgerAria: "Membership payments",
  ledgerTitle: "Membership payments",
  empty: "No membership payments yet.",
  colDate: "Date",
  colMember: "Member",
  colPlan: "Plan",
  colAmount: "Amount",
  colStatus: "Status",
  colReference: "Reference",
  colTrxId: "Gateway trx",
  colActions: "Actions",
  actionRefund: "Refund",
  refunding: "Refunding...",
};

function formatAmount(amountMinor: number, currency: string): string {
  return `${currency} ${(amountMinor / 100).toFixed(2)}`;
}

/**
 * The `/admin/membership-payments` island: a read-only ledger of membership payments with a bare
 * admin refund action. There is no policy classifier and no member-facing flow — Bangladesh has no
 * refund-policy framework, so the operator decides deliberately and the gateway records the reason.
 * It is a `"use client"` leaf that posts to the admin refund route.
 */
export function MembershipPaymentsConsole({
  payments,
  labels = DEFAULT_LABELS,
}: {
  payments: MembershipPayment[];
  labels?: MembershipPaymentsConsoleLabels;
}) {
  const router = useRouter();
  const [busyId, setBusyId] = useState<string | undefined>(undefined);
  const [statusTone, setStatusTone] = useState<StatusTone>("neutral");
  const [statusMessage, setStatusMessage] = useState(labels.statusReady);

  async function handleRefund(payment: MembershipPayment) {
    const reason = window.prompt(labels.reasonPrompt, "admin_initiated");

    if (reason === null) {
      return;
    }

    setBusyId(payment.id);

    try {
      const response = await fetchWithStaffSession(`/api/admin/membership-payments/${payment.id}/refund`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ reason: reason.trim() || "admin_initiated", revokeAccess: false }),
      });

      if (!response.ok) {
        const payload = (await response.json()) as { error?: { message?: string } };
        throw new Error(payload.error?.message || labels.errorRefund);
      }

      setStatusTone("success");
      setStatusMessage(labels.refunded);
      router.refresh();
    } catch (error) {
      setStatusTone("error");
      setStatusMessage(error instanceof Error ? error.message : labels.errorRefund);
    } finally {
      setBusyId(undefined);
    }
  }

  return (
    <div className="payments-console">
      <p
        className={`auth-status auth-status--${statusTone}`}
        role={statusTone === "error" ? "alert" : "status"}
      >
        {statusMessage}
      </p>

      <section aria-label={labels.ledgerAria} className="payments-ledger">
        <h2 className="topic-section__heading">{labels.ledgerTitle}</h2>
        {payments.length === 0 ? (
          <p className="payments-empty">{labels.empty}</p>
        ) : (
          <div className="roster-scroll">
            <table className="roster-table">
              <thead>
                <tr>
                  <th scope="col">{labels.colDate}</th>
                  <th scope="col">{labels.colMember}</th>
                  <th scope="col">{labels.colPlan}</th>
                  <th scope="col">{labels.colAmount}</th>
                  <th scope="col">{labels.colStatus}</th>
                  <th scope="col">{labels.colReference}</th>
                  <th scope="col">{labels.colTrxId}</th>
                  <th scope="col" className="roster-table__actions">
                    {labels.colActions}
                  </th>
                </tr>
              </thead>
              <tbody>
                {payments.map((payment) => {
                  const refundable = payment.status === "confirmed";

                  return (
                    <tr key={payment.id}>
                      <td className="roster-table__muted">{payment.createdAt.slice(0, 10)}</td>
                      <td className="roster-table__muted">{payment.userId}</td>
                      <td>{payment.planCode ?? "—"}</td>
                      <td className="roster-table__muted">
                        {formatAmount(payment.amountMinor, payment.currency)}
                      </td>
                      <td>
                        <span className="chip chip--outline">{payment.status}</span>
                      </td>
                      <td className="roster-table__muted">{payment.providerReference ?? "—"}</td>
                      <td className="roster-table__muted">{payment.gatewayTrxId ?? "—"}</td>
                      <td className="roster-table__actions">
                        {refundable ? (
                          <button
                            aria-label={`${labels.actionRefund} ${payment.providerReference ?? payment.id}`}
                            className="button button--ghost"
                            disabled={busyId === payment.id}
                            onClick={() => handleRefund(payment)}
                            type="button"
                          >
                            {busyId === payment.id ? labels.refunding : labels.actionRefund}
                          </button>
                        ) : (
                          <span className="roster-table__muted">—</span>
                        )}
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
