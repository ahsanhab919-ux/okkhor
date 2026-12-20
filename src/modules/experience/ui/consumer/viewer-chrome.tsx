"use client";

import Link from "next/link";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";

import { ScholarAvatar } from "../scholar-os/scholar-avatar";

import { fetchWithSession } from "@/src/modules/identity/client/session-client";

import type { AccountMenuLabels } from "./account/account-labels";
import { AccountMenu } from "./account/account-menu";
import { useLiveEvents } from "./use-live-events";

export type ViewerSummary = {
  id: string;
  name: string;
  initials: string;
  roles: readonly string[];
};

type ViewerResponse = {
  viewer: ViewerSummary | null;
  unread: number;
  membershipActive: boolean;
};

/**
 * The plan/CTA copy, resolved server-side so it stays off the client boundary: the two membership
 * badge labels plus the guest upgrade call-to-action.
 */
export type PlanLabels = { member: string; free: string; premium: string };

/** The anonymous cluster the island renders before (and without) a member — no shift for a guest. */
const ANONYMOUS_VIEWER: ViewerResponse = {
  viewer: null,
  unread: 0,
  membershipActive: false,
};

const ViewerChromeContext = createContext<ViewerResponse>(ANONYMOUS_VIEWER);

/**
 * The viewer island (`cacheable-public-surface.md` §7.3). It fetches `/api/viewer` **once** on mount
 * and holds the whole viewer-dependent state — the identity, the unread badge count, and the
 * membership fact the theme toggle branches on — so the shell can read it from one place and never
 * fetch twice. While the fetch is in flight (or for an anonymous visitor) it provides the anonymous
 * cluster, so a guest sees no shift and a member sees the controls appear (a bounded, expected swap —
 * the same class of late-arriving island as the live-events badge).
 */
export function ViewerChromeProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<ViewerResponse>(ANONYMOUS_VIEWER);

  const load = useCallback(async (signal: AbortSignal) => {
    // `fetchWithSession` heals an access token that lapsed since the last navigation, so a member who
    // is still signed in never sees the controls vanish into the anonymous cluster.
    const response = await fetchWithSession("/api/viewer", { credentials: "include", signal });
    if (!response.ok) return;
    setState((await response.json()) as ViewerResponse);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal).catch(() => {});
    return () => controller.abort();
  }, [load]);

  useLiveEvents({
    enabled: Boolean(state.viewer),
    onEvent: (event) => {
      if (event.type !== "unread-count") return;
      const payload = event.payload as { unread?: number } | undefined;
      const unread = payload?.unread;
      if (typeof unread === "number") {
        setState((previous) => ({ ...previous, unread }));
      }
    },
  });

  return <ViewerChromeContext.Provider value={state}>{children}</ViewerChromeContext.Provider>;
}

/** The shared viewer state — the shell's theme toggle reads `viewer` from it; the header reads all. */
export function useViewerChrome(): ViewerResponse {
  return useContext(ViewerChromeContext);
}

/**
 * The header-right cluster: the Scholar OS / Admin affordances, the notifications bell + unread
 * badge, and the account menu (or the Sign In link). It reads the viewer state from the island's
 * context, so it shares the provider's single `/api/viewer` read.
 */
export function ViewerChrome({
  accountMenuLabels,
  planLabels,
  minimal = false,
  signInLabel = "Sign In",
}: {
  accountMenuLabels?: AccountMenuLabels;
  planLabels: PlanLabels;
  /**
   * The marketing landing's quiet bar: drops the guest "Go Premium" upgrade link so the header is
   * just the brand + Sign In. The member cluster (bell, account menu) is unaffected.
   */
  minimal?: boolean;
  /** Localized Sign In CTA label (defaults to "Sign In"). */
  signInLabel?: string;
}) {
  const state = useViewerChrome();
  const viewer = state.viewer;
  const isScholar = viewer?.roles.includes("scholar") ?? false;

  return (
    <div className="flex items-center gap-2 shrink-0">
      {isScholar && (
        <Link
          href="/scholar-os"
          className="hidden sm:inline-flex items-center min-h-11 gap-1.5 px-3 py-1.5 rounded-xl bg-primary/15 text-primary text-xs font-bold hover:bg-primary/25 transition-colors"
        >
          <span className="material-symbols-outlined text-base">terminal</span>
          <span>Scholar OS</span>
        </Link>
      )}

      {viewer ? (
        <>
          <Link
            href="/inbox"
            aria-label="Notifications"
            className="relative inline-flex min-h-11 min-w-11 items-center justify-center p-2 rounded-full text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors"
          >
            <span className="material-symbols-outlined text-xl">notifications</span>
            {state.unread > 0 && (
              <span className="absolute top-0.5 right-0.5 min-w-4 h-4 px-1 rounded-full bg-tertiary text-on-tertiary text-[10px] font-bold flex items-center justify-center">
                {state.unread > 9 ? "9+" : state.unread}
              </span>
            )}
          </Link>
          <div className="hidden md:block">
            {accountMenuLabels ? (
              <AccountMenu
                name={viewer.name}
                initials={viewer.initials}
                planLabel={state.membershipActive ? planLabels.member : planLabels.free}
                labels={accountMenuLabels}
              />
            ) : (
              <Link
                href="/profile"
                className="flex min-h-11 min-w-11 items-center gap-2 pl-2 border-l border-outline-variant/25"
              >
                <ScholarAvatar name={viewer.name} initials={viewer.initials} size="sm" />
              </Link>
            )}
          </div>
        </>
      ) : (
        <>
          {/* The guest upgrade affordance: the plan surface redirects a signed-out visitor through
              sign-in and back, so the call-to-action works whether or not a session exists. The
              landing's minimal bar suppresses it, leaving Sign In as the sole guest action. */}
          {minimal ? null : (
            <Link
              href="/account/plan"
              className="hidden sm:inline-flex items-center min-h-11 px-3.5 py-2 rounded-xl border border-primary/40 text-primary text-xs font-bold hover:bg-primary/10 transition-colors"
            >
              {planLabels.premium}
            </Link>
          )}
          <Link
            href={`/auth?next=${encodeURIComponent("/home")}`}
            className="inline-flex min-h-11 items-center px-3.5 py-2 rounded-xl bg-gradient-to-br from-primary-container to-primary text-on-primary-container text-xs font-bold shadow-md shadow-primary/15 whitespace-nowrap"
          >
            {signInLabel}
          </Link>
        </>
      )}
    </div>
  );
}
