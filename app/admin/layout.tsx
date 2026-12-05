import { redirect } from "next/navigation";
import type { ReactNode } from "react";

import { getCommunityViewer } from "../community-session";

export const dynamic = "force-dynamic";

/**
 * The root admin gate (audit L6). Redirects instead of rendering a "Restricted" shell; the
 * per-page `canModerate`/`canReview` checks remain as defense-in-depth (spec §6.4).
 */
export default async function AdminGateLayout({ children }: { children: ReactNode }) {
  const viewer = await getCommunityViewer();

  if (!viewer) {
    redirect("/auth?next=/admin");
  }

  if (!viewer.user.roles.includes("admin")) {
    redirect("/auth");
  }

  return <>{children}</>;
}
