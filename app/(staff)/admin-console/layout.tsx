import type { Metadata } from "next";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";

import { AdminConsoleShell } from "@/src/modules/experience/ui/admin-console/admin-console-shell";
import { ADMIN_CONSOLE_NAV } from "@/src/modules/experience/ui/admin-console/console-nav";
import { visibleConsoleNav } from "@/src/modules/experience/ui/admin-console/console-nav-scopes";
import { isStaff } from "@/src/modules/identity/domain/staff-authorization";
import { getPreferences } from "@/src/modules/settings/application/settings-service";

import { getStaffViewer } from "../../settings-session";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Admin Console | Okkhor",
};

function initialsOf(displayName: string): string {
  return (
    displayName
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? "")
      .join("") || "?"
  );
}

/**
 * The staff composition root for the Admin Console (`ADR-010`). It admits the **staff audience** —
 * not a role — and renders only the nav the session's scopes permit (spec §6.5). The redirect to
 * `/home` is unreachable in practice, because the edge already sends a member away from
 * `/admin-console*`; it agrees with the edge rather than fighting it (never `/auth`, which would
 * loop).
 */
export default async function AdminConsoleLayout({ children }: { children: ReactNode }) {
  const viewer = await getStaffViewer();

  if (!viewer) {
    redirect("/auth/admin?next=%2Fadmin-console");
  }

  if (!isStaff(viewer.claims)) {
    redirect("/home");
  }

  const preferences = await getPreferences(viewer.actor);
  const theme = preferences.theme === "light" ? "light" : "dark";
  const nav = visibleConsoleNav(viewer.claims, ADMIN_CONSOLE_NAV);

  return (
    <AdminConsoleShell
      theme={theme}
      viewerInitials={initialsOf(viewer.user.displayName)}
      viewerName={viewer.user.displayName}
      nav={nav}
    >
      {children}
    </AdminConsoleShell>
  );
}
