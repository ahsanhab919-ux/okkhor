import { redirect } from "next/navigation";
import { AdminScholarsConsoleScreen } from "@/src/modules/experience/ui/admin-console";
import { listApplicationsForReview } from "@/src/modules/verification/application/verification-service";

import { getSettingsViewer } from "../../../settings-session";

export const dynamic = "force-dynamic";

export default async function AdminConsoleScholarsPage() {
  const viewer = await getSettingsViewer();

  if (!viewer || !viewer.user.roles.includes("admin")) {
    redirect("/auth");
  }

  const applications = await listApplicationsForReview({
    id: viewer.user.id,
    roles: viewer.user.roles,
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
