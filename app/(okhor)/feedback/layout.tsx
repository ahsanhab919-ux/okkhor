import type { Metadata } from "next";
import type { ReactNode } from "react";

import { ConsumerShellServer } from "../consumer-shell-server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Feedback | Okkhor",
  description: "Share your thoughts with the Okkhor archive team.",
};

type FeedbackLayoutProps = {
  children: ReactNode;
};

/**
 * The `/feedback` shell. The edge middleware already rejects unauthenticated requests; the page and
 * the feedback endpoint re-check the session defensively (`feedback-slice.md` §7). Rendered inside
 * the okhor consumer shell, which resolves its own chrome copy server-side.
 */
export default function FeedbackLayout({ children }: FeedbackLayoutProps) {
  return <ConsumerShellServer>{children}</ConsumerShellServer>;
}
