import { redirect } from "next/navigation";
import { AdminPaymentsConsoleScreen } from "@/src/modules/experience/ui/admin-console";
import { listRevenueEntries } from "@/src/modules/payments/application/payment-service";

import { getSettingsViewer } from "../../../settings-session";

export const dynamic = "force-dynamic";

export default async function AdminConsolePaymentsPage() {
  const viewer = await getSettingsViewer();

  if (!viewer || !viewer.user.roles.includes("admin")) {
    redirect("/auth");
  }

  const entries = await listRevenueEntries({ id: viewer.user.id, roles: viewer.user.roles });

  return (
    <AdminPaymentsConsoleScreen
      initialEntries={entries.map((entry) => ({
        id: entry.id,
        label: entry.label,
        source: entry.source,
        amount: entry.amount,
        status: entry.status,
        recordedAt: entry.recordedAt,
      }))}
      viewerName={viewer.user.displayName}
    />
  );
}
