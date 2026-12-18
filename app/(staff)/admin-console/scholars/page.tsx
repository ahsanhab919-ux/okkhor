import { redirect } from "next/navigation";
import {
  AdminScholarsConsoleScreen,
} from "@/src/modules/experience/ui/admin-console/admin-scholars-screen";
import { hasScope } from "@/src/modules/identity/domain/staff-authorization";
import { listApplicationsForReview } from "@/src/modules/verification/application/verification-service";

import { getSettingsViewer } from "../../../settings-session";

export const dynamic = "force-dynamic";

export default async function AdminConsoleScholarsPage() {
  const viewer = await getSettingsViewer();

  if (!viewer) {
    redirect("/auth?next=%2Fadmin-console");
  }

  if (!hasScope(viewer.claims, "scholar-review")) {
    redirect("/admin-console");
  }

  const applications = await listApplicationsForReview({
    id: viewer.user.id,
    roles: viewer.user.roles,
    claims: viewer.claims,
  });

  return (
    <AdminScholarsConsoleScreen
      initialApplications={applications.map((app) => ({
        id: app.id,
        userId: app.applicantId,
        fullName: app.displayName || "Unnamed Applicant",
        affiliation:
          app.affiliations.map((a) => a.organization).filter(Boolean).join(", ") || "Independent",
        specialization: app.specializations.join(", ") || "General",
        status: app.status,
        updatedAt: app.updatedAt,
      }))}
    />
  );
}
