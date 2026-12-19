import { redirect } from "next/navigation";
import {
  AdminTasksConsoleScreen,
} from "@/src/modules/experience/ui/admin-console/admin-tasks-screen";
import { listMembers } from "@/src/modules/identity/application/auth-service";
import { hasScope } from "@/src/modules/identity/domain/staff-authorization";
import { listAdminTasks } from "@/src/modules/tasks/application/task-service";

import { getStaffViewer } from "../../../settings-session";

export const dynamic = "force-dynamic";

export default async function AdminConsoleTasksPage() {
  const viewer = await getStaffViewer();

  if (!viewer) {
    redirect("/auth/admin?next=%2Fadmin-console");
  }

  if (!hasScope(viewer.claims, "task-manager")) {
    redirect("/admin-console");
  }

  const actor = { id: viewer.user.id, roles: viewer.user.roles, claims: viewer.claims };
  const [tasks, members] = await Promise.all([listAdminTasks(actor), listMembers(actor)]);

  return (
    <AdminTasksConsoleScreen
      assigneeOptions={members.map((member) => ({
        id: member.id,
        displayName: member.displayName,
      }))}
      initialTasks={tasks}
    />
  );
}
