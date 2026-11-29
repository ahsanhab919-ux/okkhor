import React from "react";

import { ProtectedWorkspaceShell } from "@/src/modules/identity/ui/protected-workspace-shell";

import { getChromeContext } from "./i18n";

/**
 * The workspace shell with the active locale's chrome resolved at the composition root. This is the
 * single seam `app/**` uses to wrap a protected surface: it reads the request locale, resolves the
 * shared chrome copy and nav server-side, and hands the (client) shell plain strings, so the catalog
 * never enters the client bundle (`ADR-002`, `bangla-localization-slice.md` §8).
 */
export async function WorkspaceShell({
  eyebrow,
  title,
  children,
}: {
  eyebrow: string;
  title: string;
  children: React.ReactNode;
}) {
  const { labels, navItems } = await getChromeContext();

  return (
    <ProtectedWorkspaceShell eyebrow={eyebrow} items={navItems} labels={labels} title={title}>
      {children}
    </ProtectedWorkspaceShell>
  );
}
