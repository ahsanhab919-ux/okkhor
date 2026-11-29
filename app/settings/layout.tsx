import type { Metadata } from "next";
import React from "react";

import { ProtectedWorkspaceShell } from "@/src/modules/identity/ui/protected-workspace-shell";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Settings | Okkhor",
  description: "Your Okkhor account details and archive preferences.",
};

type SettingsLayoutProps = {
  children: React.ReactNode;
};

/**
 * The `/settings` shell. The edge middleware already rejects unauthenticated requests; the page and
 * the settings endpoint re-check the session defensively (`settings-slice.md` §7).
 */
export default function SettingsLayout({ children }: SettingsLayoutProps) {
  return (
    <ProtectedWorkspaceShell eyebrow="YOUR SETTINGS" title="Settings">
      {children}
    </ProtectedWorkspaceShell>
  );
}
