import { redirect } from "next/navigation";
import React from "react";

import { HeroFrame } from "@/src/modules/experience/ui/consumer/primitives";
import { hasScope } from "@/src/modules/identity/domain/staff-authorization";
import { listMembershipPayments } from "@/src/modules/membership/application/membership-service";
import { MembershipPaymentsConsole } from "@/src/modules/membership/ui/membership-payments-console";

import { getStaffViewer } from "../../../settings-session";

export const dynamic = "force-dynamic";

/**
 * The console's membership-payments ledger (`/admin-console/membership-payments`), the
 * surviving-console port of the retired `/admin/membership-payments`. It reuses the
 * `MembershipPaymentsConsole` island (a read-only ledger with a deliberate admin-only refund).
 *
 * **W-E7 (decision):** membership payments earns its **own** route rather than merging into
 * `/admin-console/payments` â€” that screen is the subscription/payment overview, a distinct ledger,
 * so a dedicated route preserves the refund capability without reworking the existing screen.
 */
export default async function AdminConsoleMembershipPaymentsPage() {
  const viewer = await getStaffViewer();

  if (!viewer) {
    redirect("/auth/admin?next=%2Fadmin-console");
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
      <HeroFrame
        className="mb-6"
        eyebrow="Administration"
        title="Membership Payments"
        lead="Every membership payment recorded by the checkout, with the gateway ids that let a refund be issued deliberately. Access is revoked only by an explicit administrative decision."
      />

      <MembershipPaymentsConsole payments={payments} />
    </>
  );
}
