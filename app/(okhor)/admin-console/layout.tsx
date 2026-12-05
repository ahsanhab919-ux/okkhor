import type { Metadata } from "next";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";

import { AdminConsoleShell } from "@/src/modules/experience/ui/admin-console";
import { getPreferences } from "@/src/modules/settings/application/settings-service";

import { getSettingsViewer } from "../../settings-session";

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

/** Strict admin-only composition root for the unified `okhor-new` Admin Console (`ADR-010`). */
export default async function AdminConsoleLayout({ children }: { children: ReactNode }) {
  const viewer = await getSettingsViewer();

  if (!viewer) {
    redirect("/auth?next=%2Fadmin-console");
  }

  const preferences = await getPreferences(viewer.actor);
  const theme = preferences.theme === "light" ? "light" : "dark";

  if (!viewer.user.roles.includes("admin")) {
    redirect("/auth");
  }

  return (
    <AdminConsoleShell
      theme={theme}
      viewerInitials={initialsOf(viewer.user.displayName)}
      viewerName={viewer.user.displayName}
    >
      {children}
    </AdminConsoleShell>
  );
}
