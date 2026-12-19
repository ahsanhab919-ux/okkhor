import { redirect } from "next/navigation";
import {
  AdminPermissionsConsoleScreen,
} from "@/src/modules/experience/ui/admin-console/admin-ops-screens";
import {
  listMembers,
  listStaffDirectory,
} from "@/src/modules/identity/application/auth-service";
import { isOwner, isStaff } from "@/src/modules/identity/domain/staff-authorization";

import { getStaffViewer } from "../../../settings-session";

export const dynamic = "force-dynamic";

export default async function AdminConsolePermissionsPage() {
  const viewer = await getStaffViewer();

  if (!viewer) {
    redirect("/auth/owner?next=%2Fadmin-console%2Fpermissions");
  }

  if (!isStaff(viewer.claims)) {
    redirect("/home");
  }

  if (!isOwner(viewer.claims)) {
    redirect("/admin-console");
  }

  const actor = { id: viewer.user.id, roles: viewer.user.roles, claims: viewer.claims };
  const [members, staff] = await Promise.all([listMembers(actor), listStaffDirectory(viewer.claims)]);

  return (
    <AdminPermissionsConsoleScreen
      counts={{
        learners: members.filter((m) => m.roles.includes("learner")).length,
        scholars: members.filter((m) => m.roles.includes("scholar")).length,
        // The third card is the internal roster. The owner is not an administrator (Â§3.1), so only
        // `staffTier === "admin"` rows are counted â€” the same owner/admin distinction the console
        // nav and the owner console already draw.
        admins: staff.filter((entry) => entry.staffTier === "admin").length,
      }}
    />
  );
}
