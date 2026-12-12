import { redirect } from "next/navigation";
import React from "react";

import { hasScope } from "@/src/modules/identity/domain/staff-authorization";
import { listMembershipPayments } from "@/src/modules/membership/application/membership-service";
import { MembershipPaymentsConsole } from "@/src/modules/membership/ui/membership-payments-console";

import { getSettingsViewer } from "../../../settings-session";

export const dynamic = "force-dynamic";

/**
 * The console's membership-payments ledger (`/admin-console/membership-payments`), the
 * surviving-console port of the retired `/admin/membership-payments`. It reuses the
 * `MembershipPaymentsConsole` island (a read-only ledger with a deliberate admin-only refund).
 *
 * **W-E7 (decision):** membership payments earns its **own** route rather than merging into
 * `/admin-console/payments` — that screen is the subscription/payment overview, a distinct ledger,
 * so a dedicated route preserves the refund capability without reworking the existing screen.
 */
export default async function AdminConsoleMembershipPaymentsPage() {
  const viewer = await getSettingsViewer();

  if (!viewer) {
    redirect("/auth?next=%2Fadmin-console");
  }

  if (!hasScope(viewer.claims, "membership-admin")) {
    redirect("/admin-console");
  }

  const payments = await listMembershipPayments(
    { id: viewer.user.id, roles: viewer.user.roles, claims: viewer.claims },
    { limit: 100 },
  );

  return (
    <>
      <div className="mb-6">
        <span className="text-[11px] font-bold uppercase tracking-widest text-primary">
          Administration
        </span>
        <h1 className="font-headline text-2xl sm:text-3xl font-extrabold tracking-tight text-on-surface mt-0.5">
          Membership Payments
        </h1>
        <p className="text-sm text-on-surface-variant mt-1">
          Every membership payment recorded by the checkout, with the gateway ids that let a refund be
          issued deliberately. Access is revoked only by an explicit administrative decision.
        </p>
      </div>

      <MembershipPaymentsConsole payments={payments} />
    </>
  );
}
