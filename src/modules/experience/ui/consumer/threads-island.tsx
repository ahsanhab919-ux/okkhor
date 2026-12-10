"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import type { CommunityThreadSummary } from "@/src/modules/community/domain/community-types";
import { ThreadList } from "@/src/modules/community/ui/thread-list";

/** The localized copy the profile thread island renders, resolved server-side as plain strings. */
export type ThreadsIslandLabels = {
  empty: string;
  signIn: string;
  signInSuffix: string;
  href: string;
};

/**
 * `/u/[id]`'s members-only thread list (`cacheable-public-surface.md` §7.3, ADR-012 2c). The profile
 * chrome and the published research list are the static artifact; this island fetches the member's
 * threads for a signed-in visitor and renders the sign-in prompt for everyone else. `ThreadList` is
 * safe to render on the client, so the same discussion cards appear here as on every other surface.
 */
export function ThreadsIsland({
  authorId,
  labels,
}: {
  authorId: string;
  labels: ThreadsIslandLabels;
}) {
  const [state, setState] = useState<{
    status: "loading" | "guest" | "member";
    threads: CommunityThreadSummary[];
  }>({ status: "loading", threads: [] });

  useEffect(() => {
    const controller = new AbortController();

    void (async () => {
      try {
        const response = await fetch(`/api/community/threads?author=${encodeURIComponent(authorId)}`, {
          credentials: "include",
          signal: controller.signal,
        });

        if (response.status === 401) {
          setState({ status: "guest", threads: [] });
          return;
        }
        if (!response.ok) {
          setState({ status: "guest", threads: [] });
          return;
        }

        const body = (await response.json()) as { threads: CommunityThreadSummary[] };
        setState({ status: "member", threads: body.threads });
      } catch {
        // Abort on unmount is expected; otherwise leave the loading state and retry on the next mount.
      }
    })();

    return () => controller.abort();
  }, [authorId]);

  if (state.status === "loading") return <p aria-busy="true">…</p>;

  if (state.status === "guest") {
    return (
      <p>
        <Link className="inline-link" href={labels.href}>
          {labels.signIn}
        </Link>{" "}
        {labels.signInSuffix}
      </p>
    );
  }

  return <ThreadList emptyMessage={labels.empty} threads={state.threads} />;
}
