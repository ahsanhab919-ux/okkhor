import { redirect } from "next/navigation";
import { AdminPermissionsConsoleScreen } from "@/src/modules/experience/ui/admin-console";
import { listMembers } from "@/src/modules/identity/application/auth-service";
import { isOwner } from "@/src/modules/identity/domain/staff-authorization";

import { getSettingsViewer } from "../../../settings-session";

export const dynamic = "force-dynamic";

export default async function AdminConsolePermissionsPage() {
  const viewer = await getSettingsViewer();

  if (!viewer) {
    redirect("/auth?next=%2Fadmin-console");
  }

  if (!isOwner(viewer.claims)) {
    redirect("/admin-console");
  }

  const members = await listMembers({
    id: viewer.user.id,
    roles: viewer.user.roles,
    claims: viewer.claims,
  });

  return (
    <AdminPermissionsConsoleScreen
      counts={{
        learners: members.filter((m) => m.roles.includes("learner")).length,
        scholars: members.filter((m) => m.roles.includes("scholar")).length,
        admins: members.filter((m) => m.roles.includes("admin")).length,
      }}
    />
  );
}
