import { redirect } from "next/navigation";
import {
  AdminPermissionsConsoleScreen,
} from "@/src/modules/experience/ui/admin-console/admin-ops-screens";
import {
  listMembers,
  listStaffDirectory,
} from "@/src/modules/identity/application/auth-service";
import { isOwner } from "@/src/modules/identity/domain/staff-authorization";

import { getSettingsViewer } from "../../../settings-session";

export const dynamic = "force-dynamic";

export default async function AdminConsolePermissionsPage() {
  const viewer = await getSettingsViewer();

  if (!viewer || !isOwner(viewer.claims)) {
    redirect("/auth");
  }

  const actor = { id: viewer.user.id, roles: viewer.user.roles, claims: viewer.claims };
  const [members, staff] = await Promise.all([listMembers(actor), listStaffDirectory(viewer.claims)]);

  return (
    <AdminPermissionsConsoleScreen
      counts={{
        learners: members.filter((m) => m.roles.includes("learner")).length,
        scholars: members.filter((m) => m.roles.includes("scholar")).length,
        // The third card is the internal roster. The owner is not an administrator (§3.1), so only
        // `staffTier === "admin"` rows are counted — the same owner/admin distinction the console
        // nav and the owner console already draw.
        admins: staff.filter((entry) => entry.staffTier === "admin").length,
      }}
    />
  );
}
