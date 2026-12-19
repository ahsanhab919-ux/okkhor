import { redirect } from "next/navigation";
import {
  AdminPaymentsConsoleScreen,
} from "@/src/modules/experience/ui/admin-console/admin-payments-screen";
import { listMembers } from "@/src/modules/identity/application/auth-service";
import { hasScope } from "@/src/modules/identity/domain/staff-authorization";
import { listRevenueEntries } from "@/src/modules/payments/application/payment-service";

import { getStaffViewer } from "../../../settings-session";

export const dynamic = "force-dynamic";

export default async function AdminConsolePaymentsPage() {
  const viewer = await getStaffViewer();

  if (!viewer) {
    redirect("/auth/admin?next=%2Fadmin-console");
  }

  if (!hasScope(viewer.claims, "finance")) {
    redirect("/admin-console");
  }

  const actor = { id: viewer.user.id, roles: viewer.user.roles, claims: viewer.claims };
  const [entries, members] = await Promise.all([listRevenueEntries(actor), listMembers(actor)]);

  // The scholars a revenue entry can be attributed to. Attribution is what turns a platform inflow into
  // a scholar's channel income, surfaced in their creator-scoped Analytics and Wallet.
  const scholars = members
    .filter((member) => member.roles.includes("scholar"))
    .map((member) => ({ id: member.id, name: member.displayName }));
  const scholarNameById = new Map(scholars.map((scholar) => [scholar.id, scholar.name]));

  return (
    <AdminPaymentsConsoleScreen
      initialEntries={entries.map((entry) => ({
        id: entry.id,
        label: entry.label,
        source: entry.source,
        amount: entry.amount,
        status: entry.status,
        recordedAt: entry.recordedAt,
        attributedScholarName: entry.attributedScholarId
          ? (scholarNameById.get(entry.attributedScholarId) ?? entry.attributedScholarId)
          : undefined,
      }))}
      scholars={scholars}
      viewerName={viewer.user.displayName}
    />
  );
}
