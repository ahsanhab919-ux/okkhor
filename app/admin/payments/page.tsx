import type { Metadata } from "next";
import React from "react";

import { ProtectedWorkspaceShell } from "@/src/modules/identity/ui/protected-workspace-shell";
import { listRevenueEntries } from "@/src/modules/payments/application/payment-service";
import { canManagePayments } from "@/src/modules/payments/domain/payment-authorization";
import { formatTaka } from "@/src/modules/payments/ui/payment-format";
import { PaymentsConsole } from "@/src/modules/payments/ui/payments-console";

import { getCommunityViewer } from "../../community-session";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Payments & Revenue | Okkhor",
  description: "The revenue ledger: record income streams and settle them once the funds clear.",
};

/**
 * The `/admin/payments` console — the Stitch "Payments & Revenue" screen. It is a leaf route with its
 * own `ProtectedWorkspaceShell` (like `/admin` and `/admin/scholars`) and enforces the `admin` role
 * server-side. Every figure is counted from the ledger; the Stitch screen's revenue-over-time chart
 * and payout schedule have no backing here and are deliberately omitted (`ADR-001`).
 */
export default async function AdminPaymentsPage() {
  const viewer = await getCommunityViewer();

  if (!viewer || !canManagePayments(viewer.user.roles)) {
    return (
      <ProtectedWorkspaceShell eyebrow="ADMINISTRATION" title="Payments & Revenue">
        <section className="content-band" role="alert">
          <div className="section-heading">
            <div>
              <p className="eyebrow eyebrow--blue">Restricted</p>
              <h2>Administrator access required</h2>
            </div>
            <p>
              {viewer
                ? "Only administrators can manage the revenue ledger."
                : "Sign in with an administrator account to manage the revenue ledger."}
            </p>
          </div>
        </section>
      </ProtectedWorkspaceShell>
    );
  }

  const entries = await listRevenueEntries(viewer.actor);
  const settledTotal = entries
    .filter((entry) => entry.status === "settled")
    .reduce((total, entry) => total + entry.amount, 0);
  const pendingTotal = entries
    .filter((entry) => entry.status === "pending")
    .reduce((total, entry) => total + entry.amount, 0);

  return (
    <ProtectedWorkspaceShell eyebrow="ADMINISTRATION" title="Payments & Revenue">
      <section className="content-band">
        <header className="page-hero">
          <div>
            <p className="eyebrow eyebrow--blue">Administration</p>
            <h1 className="page-hero__title">Payments &amp; Revenue</h1>
            <p className="page-hero__lead">
              The revenue ledger: record income as it is booked and settle each entry once the funds
              clear. Every figure is counted from the ledger itself.
            </p>
          </div>
          <div className="page-hero__actions">
            <span className="page-hero__count">
              <strong>{formatTaka(settledTotal)}</strong>
              <span>Settled</span>
            </span>
            <span className="page-hero__count">
              <strong>{formatTaka(pendingTotal)}</strong>
              <span>Pending</span>
            </span>
          </div>
        </header>

        <PaymentsConsole entries={entries} />
      </section>
    </ProtectedWorkspaceShell>
  );
}
