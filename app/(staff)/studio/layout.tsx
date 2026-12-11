import type { Metadata } from "next";
import React from "react";

import { canAuthor } from "@/src/modules/content/domain/content-authorization";
import { StudioGateCard } from "@/src/modules/experience/ui/studio-gate";

import { getLocale } from "../../i18n-cookie";

import { ConsumerShellServer } from "../../consumer-shell-server";
import { getStudioViewer } from "./studio-session";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Authoring Studio | Okkhor",
  description: "Author and publish Bangla research summaries.",
};

type StudioLayoutProps = {
  children: React.ReactNode;
};

/**
 * The `/studio` gate, in the `okhor-new` shell. The edge middleware already rejects unauthenticated
 * requests; this server-side check enforces the author role before any authoring UI is rendered
 * (`ADR-001`). A non-author gets the shell's restricted card instead of the studio chrome.
 */
export default async function StudioLayout({ children }: StudioLayoutProps) {
  const locale = await getLocale();
  const viewer = await getStudioViewer();

  if (!viewer || !canAuthor(viewer.user.roles)) {
    return <StudioGateCard locale={locale} signedIn={Boolean(viewer)} />;
  }

  return <ConsumerShellServer locale={locale}>{children}</ConsumerShellServer>;
}
