import { redirect } from "next/navigation";
import { listAnnouncements } from "@/src/modules/communications/application/announcement-service";
import {
  AdminCommunicationsConsoleScreen,
} from "@/src/modules/experience/ui/admin-console/admin-communications-screen";
import { hasScope } from "@/src/modules/identity/domain/staff-authorization";

import { getSettingsViewer } from "../../../settings-session";

export const dynamic = "force-dynamic";

export default async function AdminConsoleCommunicationsPage() {
  const viewer = await getSettingsViewer();

  if (!viewer) {
    redirect("/auth?next=%2Fadmin-console");
  }

  if (!hasScope(viewer.claims, "communications")) {
    redirect("/admin-console");
  }

  const announcements = await listAnnouncements({
    id: viewer.user.id,
    roles: viewer.user.roles,
    claims: viewer.claims,
  });

  return (
    <AdminCommunicationsConsoleScreen
      initialAnnouncements={announcements.map((row) => ({
        id: row.id,
        title: row.title,
        body: row.body,
        segment: row.segment,
        channel: row.channel,
        status: row.status,
        createdAt: row.createdAt,
      }))}
    />
  );
}
