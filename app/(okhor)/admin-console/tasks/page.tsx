import { redirect } from "next/navigation";
import { AdminTasksConsoleScreen } from "@/src/modules/experience/ui/admin-console";
import { listMembers } from "@/src/modules/identity/application/auth-service";
import { listAdminTasks } from "@/src/modules/tasks/application/task-service";

import { getSettingsViewer } from "../../../settings-session";

export const dynamic = "force-dynamic";

export default async function AdminConsoleTasksPage() {
  const viewer = await getSettingsViewer();

  if (!viewer || !viewer.user.roles.includes("admin")) {
    redirect("/auth");
  }

  const actor = { id: viewer.user.id, roles: viewer.user.roles };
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
