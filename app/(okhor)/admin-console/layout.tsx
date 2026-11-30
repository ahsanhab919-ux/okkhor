import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";

import { AdminConsoleShell } from "@/src/modules/experience/ui/admin-console";
import { getPreferences } from "@/src/modules/settings/application/settings-service";

import { getLocale } from "../../i18n";
import { getSettingsViewer } from "../../settings-session";
import { getAdminShellLabels } from "../okhor-copy";

export const dynamic = "force-dynamic";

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
  const [viewer, locale] = await Promise.all([getSettingsViewer(), getLocale()]);

  if (!viewer) {
    redirect("/auth?next=%2Fadmin-console");
  }

  const preferences = await getPreferences(viewer.actor);
  const theme = preferences.theme === "light" ? "light" : "dark";
  const labels = getAdminShellLabels(locale);

  if (!viewer.user.roles.includes("admin")) {
    return (
      <div
        className={`${theme === "dark" ? "dark " : ""}okhor-shell min-h-screen bg-surface text-on-surface flex items-center justify-center p-6`}
      >
        <section
          role="alert"
          className="max-w-lg w-full p-8 rounded-2xl bg-surface-container border border-outline-variant/25 shadow-xl space-y-4"
        >
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-error/15 text-error text-[11px] font-bold uppercase tracking-wider">
            <span className="material-symbols-outlined text-sm">lock</span>
            {labels.gateBadge}
          </span>
          <h1 className="font-headline text-2xl font-extrabold text-on-surface">
            {labels.gateTitle}
          </h1>
          <p className="text-sm text-on-surface-variant">{labels.gateDescription}</p>
          <div className="flex flex-wrap gap-3 pt-2">
            <Link
              href="/archive"
              className="px-4 py-2.5 rounded-xl bg-primary text-on-primary-container text-xs font-bold"
            >
              {labels.gateCta}
            </Link>
          </div>
        </section>
      </div>
    );
  }

  return (
    <AdminConsoleShell
      labels={labels}
      locale={locale}
      theme={theme}
      viewerInitials={initialsOf(viewer.user.displayName)}
      viewerName={viewer.user.displayName}
    >
      {children}
    </AdminConsoleShell>
  );
}
