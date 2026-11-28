import type { Metadata } from "next";
import React from "react";

import { ProtectedWorkspaceShell } from "@/src/modules/identity/ui/protected-workspace-shell";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Journal Club Sessions | Okkhor",
  description: "Scheduled journal-club sessions on published research items, and your RSVP.",
};

type SessionsLayoutProps = {
  children: React.ReactNode;
};

/**
 * The `/sessions` shell. The edge middleware already rejects unauthenticated requests; every
 * sessions endpoint re-checks the session defensively (`journal-club-sessions-slice.md` §7, §13.8).
 */
export default function SessionsLayout({ children }: SessionsLayoutProps) {
  return (
    <ProtectedWorkspaceShell eyebrow="LIVE READING" title="Journal Club Sessions">
      {children}
    </ProtectedWorkspaceShell>
  );
}
