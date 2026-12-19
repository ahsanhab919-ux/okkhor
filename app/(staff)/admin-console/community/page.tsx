import { redirect } from "next/navigation";
import {
  AdminCommunityConsoleScreen,
} from "@/src/modules/experience/ui/admin-console/admin-community-screens";
import { listModerationQueue } from "@/src/modules/community/application/community-service";
import { canManageCommunity } from "@/src/modules/community/domain/community-authorization";

import { getStaffViewer } from "../../../settings-session";

export const dynamic = "force-dynamic";

function excerpt(body: string) {
  return body.length > 180 ? `${body.slice(0, 180).trimEnd()}â€¦` : body;
}

/**
 * The console's moderation queue (`/admin-console/community`), the surviving-console port of the
 * retired `/admin/community`. The layout gates the route to administrators; the `admin` check here
 * is the second line of defence (`ADR-001`).
 */
export default async function AdminConsoleCommunityPage() {
  const viewer = await getStaffViewer();

  if (!viewer) {
    redirect("/auth/admin?next=%2Fadmin-console");
  }

  if (!canManageCommunity(viewer.claims)) {
    redirect("/admin-console");
  }

  const threads = await listModerationQueue(
    { id: viewer.user.id, roles: viewer.user.roles, claims: viewer.claims },
    { limit: 50 },
  );

  return (
    <AdminCommunityConsoleScreen
      initialThreads={threads.map((thread) => ({
        id: thread.id,
        title: thread.title,
        category: thread.category,
        excerpt: excerpt(thread.body),
        moderationState: thread.moderationState,
        locked: thread.locked,
        replyCount: thread.replyCount,
        createdAt: thread.createdAt,
      }))}
    />
  );
}
