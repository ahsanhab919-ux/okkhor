import { redirect } from "next/navigation";
import { AdminUsersConsoleScreen } from "@/src/modules/experience/ui/admin-console";
import { listMembers } from "@/src/modules/identity/application/auth-service";

import { getSettingsViewer } from "../../../settings-session";

export const dynamic = "force-dynamic";

export default async function AdminConsoleUsersPage() {
  const viewer = await getSettingsViewer();

  if (!viewer || !viewer.user.roles.includes("admin")) {
    redirect("/auth");
  }

  const members = await listMembers({ id: viewer.user.id, roles: viewer.user.roles });

  return (
    <AdminUsersConsoleScreen
      canManageAdmins={viewer.user.roles.includes("super_admin")}
      initialUsers={members.map((member) => ({
        id: member.id,
        displayName: member.displayName,
        roles: [...member.roles],
        createdAt: member.createdAt,
        lastLoginAt: member.lastLoginAt,
      }))}
    />
  );
}
