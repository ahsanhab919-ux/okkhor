import type { Metadata } from "next";
import React from "react";

import { ProtectedWorkspaceShell } from "@/src/modules/identity/ui/protected-workspace-shell";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Feedback | Okkhor",
  description: "Share your thoughts with the Okkhor archive team.",
};

type FeedbackLayoutProps = {
  children: React.ReactNode;
};

/**
 * The `/feedback` shell. The edge middleware already rejects unauthenticated requests; the page and
 * the feedback endpoint re-check the session defensively (`feedback-slice.md` §7).
 */
export default function FeedbackLayout({ children }: FeedbackLayoutProps) {
  return (
    <ProtectedWorkspaceShell eyebrow="FEEDBACK" title="Share Your Thoughts">
      {children}
    </ProtectedWorkspaceShell>
  );
}
