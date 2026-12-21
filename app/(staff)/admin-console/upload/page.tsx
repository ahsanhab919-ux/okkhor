import { redirect } from "next/navigation";
import {
  AdminUploadConsoleScreen,
} from "@/src/modules/experience/ui/admin-console/admin-ops-screens";
import { hasScope, isStaff } from "@/src/modules/identity/domain/staff-authorization";
import { listBatches } from "@/src/modules/media/application/media-service";
import { BulkUploadWorkbench } from "@/src/modules/media/ui/bulk-upload-workbench";

import { getStaffViewer } from "../../../settings-session";

export const dynamic = "force-dynamic";

export default async function AdminConsoleUploadPage() {
  const viewer = await getStaffViewer();

  if (!viewer) {
    redirect("/auth/admin?next=%2Fadmin-console%2Fupload");
  }

  if (!isStaff(viewer.claims)) {
    redirect("/home");
  }

  if (!hasScope(viewer.claims, "media-manager")) {
    redirect("/admin-console");
  }

  const batches = await listBatches({ id: viewer.user.id, roles: viewer.user.roles, claims: viewer.claims });

  return (
    <>
      <AdminUploadConsoleScreen
        batches={batches.map((batch) => ({
          id: batch.id,
          label: batch.label,
          status: batch.status,
          assetCount: batch.assetCount,
          uploadedCount: batch.uploadedCount,
          updatedAt: batch.updatedAt,
        }))}
      />
      <div className="mt-8">
        <BulkUploadWorkbench locale="en" />
      </div>
    </>
  );
}
