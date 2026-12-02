import type { Metadata } from "next";
import React from "react";

import { WorkspaceShell } from "@/app/workspace-shell";
import { listMembershipPayments } from "@/src/modules/membership/application/membership-service";
import { MembershipPaymentsConsole } from "@/src/modules/membership/ui/membership-payments-console";
import { canManagePayments } from "@/src/modules/payments/domain/payment-authorization";

import { getCommunityViewer } from "../../community-session";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Membership Payments | Okkhor",
  description: "The membership payment ledger, with a deliberate admin-only refund rail.",
};

/**
 * The `/admin/membership-payments` console: a read-only ledger of every membership payment with a
 * bare admin refund action. It is a leaf route with its own `WorkspaceShell` (like `/admin/payments`)
 * and enforces the `admin` role server-side. It is deliberately not a member-facing surface and has
 * no refund-policy classifier — the operator refunds deliberately (`increment 5` redesign).
 */
export default async function AdminMembershipPaymentsPage() {
  const viewer = await getCommunityViewer();

  if (!viewer || !canManagePayments(viewer.user.roles)) {
    return (
      <WorkspaceShell eyebrow="ADMINISTRATION" title="Membership Payments">
        <section className="content-band" role="alert">
          <div className="section-heading">
            <div>
              <p className="eyebrow eyebrow--blue">Restricted</p>
              <h2>Administrator access required</h2>
            </div>
            <p>
              {viewer
                ? "Only administrators can manage membership payments."
                : "Sign in with an administrator account to manage membership payments."}
            </p>
          </div>
        </section>
      </WorkspaceShell>
    );
  }

  const payments = await listMembershipPayments(viewer.actor, { limit: 100 });

  return (
    <WorkspaceShell eyebrow="ADMINISTRATION" title="Membership Payments">
      <section className="content-band">
        <header className="page-hero">
          <div>
            <p className="eyebrow eyebrow--blue">Administration</p>
            <h1 className="page-hero__title">Membership Payments</h1>
            <p className="page-hero__lead">
              Every membership payment recorded by the checkout, with the gateway ids that let a
              refund be issued deliberately. Access is revoked only by an explicit administrative
              decision.
            </p>
          </div>
        </header>

        <MembershipPaymentsConsole payments={payments} />
      </section>
    </WorkspaceShell>
  );
}
