import { redirect } from "next/navigation";
import {
  AdminUsersConsoleScreen,
} from "@/src/modules/experience/ui/admin-console/admin-users-screen";
import { listMembers } from "@/src/modules/identity/application/auth-service";
import { isOwner } from "@/src/modules/identity/domain/staff-authorization";

import { getStaffViewer } from "../../../settings-session";

export const dynamic = "force-dynamic";

export default async function AdminConsoleUsersPage() {
  const viewer = await getStaffViewer();

  if (!viewer) {
    redirect("/auth/admin?next=%2Fadmin-console%2Fusers");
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
    <AdminUsersConsoleScreen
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
