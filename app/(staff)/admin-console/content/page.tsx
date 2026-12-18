import { redirect } from "next/navigation";
import { listItemsForReview } from "@/src/modules/content/application/content-service";
import {
  AdminContentConsoleScreen,
} from "@/src/modules/experience/ui/admin-console/admin-content-screen";
import { hasScope } from "@/src/modules/identity/domain/staff-authorization";

import { getSettingsViewer } from "../../../settings-session";

export const dynamic = "force-dynamic";

export default async function AdminConsoleContentPage() {
  const viewer = await getSettingsViewer();

  if (!viewer) {
    redirect("/auth?next=%2Fadmin-console");
  }

  if (!hasScope(viewer.claims, "content-review")) {
    redirect("/admin-console");
  }

  const items = await listItemsForReview({ id: viewer.user.id, roles: viewer.user.roles, claims: viewer.claims });

  return (
    <AdminContentConsoleScreen
      initialItems={items.map((item) => ({
        id: item.id,
        title: item.title,
        status: item.status,
        tags: item.tags,
        hasBanglaSummary: Boolean(item.summaryBn.trim()),
        updatedAt: item.updatedAt,
      }))}
    />
  );
}
