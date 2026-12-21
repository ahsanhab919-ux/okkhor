"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { logoutSession } from "@/src/modules/identity/client/session-client";
import { DEFAULT_LOCALE } from "@/src/modules/platform/domain/locale";
import { localizePath, parseLocaleFromPath } from "@/src/modules/platform/domain/locale-path";

import { ScholarAvatar } from "../../scholar-os/scholar-avatar";

import { ACCOUNT_SECTIONS } from "./account-sections";
import type { AccountMenuLabels } from "./account-labels";

/**
 * The signed-in member's account menu that replaces the bare avatar link in the shell. The trigger
 * shows the plan badge and avatar; the dropdown exposes the Hub sections plus a Sign out action.
 * Copy is resolved server-side and passed in as plain strings (`ADR-002`).
 */
export function AccountMenu({
  name,
  initials,
  planLabel,
  labels,
}: {
  name: string;
  initials: string;
  planLabel: string;
  labels: AccountMenuLabels;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [signOutFailed, setSignOutFailed] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const pathname = usePathname();

  useEffect(() => {
    if (!open) return;

    function handlePointer(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
      }
    }

    document.addEventListener("mousedown", handlePointer);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointer);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  async function signOut() {
    setBusy(true);
    setSignOutFailed(false);

    try {
      await logoutSession();
      // Land on the farewell surface rather than dropping silently to the landing page — the member
      // gets the sign-out confirmed, the reassurance that a session only has to be closed on a
      // shared device, and a way back (`signed-out-screen.tsx`).
      const locale = parseLocaleFromPath(pathname) ?? DEFAULT_LOCALE;
      window.location.assign(localizePath(locale, "/signed-out"));
    } catch {
      setSignOutFailed(true);
      setBusy(false);
    }
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={labels.ariaLabel}
        className="flex items-center gap-2 pl-2 border-l border-outline-variant/25"
      >
        <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-primary/15 text-primary text-[10px] font-bold">
          {planLabel}
        </span>
        <ScholarAvatar name={name} initials={initials} size="sm" />
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 mt-2 w-56 max-h-[calc(100vh-5rem)] overflow-y-auto rounded-2xl bg-surface-container-lowest border border-outline-variant/25 shadow-lg p-2 flex flex-col z-50"
        >
          <div className="px-3 py-2">
            <strong className="block text-sm text-on-surface">{name}</strong>
            <span className="text-xs text-on-surface-variant">{planLabel}</span>
          </div>

          <Link
            href={localizePath(parseLocaleFromPath(pathname) ?? DEFAULT_LOCALE, "/community")}
            role="menuitem"
            onClick={() => setOpen(false)}
            className="flex items-center gap-3 px-3 py-2 rounded-xl text-sm font-semibold text-on-surface-variant hover:bg-surface-container hover:text-on-surface"
          >
            <span className="material-symbols-outlined text-lg">forum</span>
            <span>Community</span>
          </Link>

          <Link
            href={localizePath(parseLocaleFromPath(pathname) ?? DEFAULT_LOCALE, "/profiles")}
            role="menuitem"
            onClick={() => setOpen(false)}
            className="flex items-center gap-3 px-3 py-2 rounded-xl text-sm font-semibold text-on-surface-variant hover:bg-surface-container hover:text-on-surface"
          >
            <span className="material-symbols-outlined text-lg">switch_account</span>
            <span>Switch profile</span>
          </Link>

          <Link
            href={localizePath(parseLocaleFromPath(pathname) ?? DEFAULT_LOCALE, "/account/history")}
            role="menuitem"
            onClick={() => setOpen(false)}
            className="flex items-center gap-3 px-3 py-2 rounded-xl text-sm font-semibold text-on-surface-variant hover:bg-surface-container hover:text-on-surface"
          >
            <span className="material-symbols-outlined text-lg">history</span>
            <span>Watch history</span>
          </Link>

          <Link
            href={localizePath(parseLocaleFromPath(pathname) ?? DEFAULT_LOCALE, "/library/downloads")}
            role="menuitem"
            onClick={() => setOpen(false)}
            className="flex items-center gap-3 px-3 py-2 rounded-xl text-sm font-semibold text-on-surface-variant hover:bg-surface-container hover:text-on-surface"
          >
            <span className="material-symbols-outlined text-lg">download</span>
            <span>Downloads</span>
          </Link>

          {ACCOUNT_SECTIONS.map((section) => (
            <Link
              key={section.key}
              href={section.href}
              role="menuitem"
              onClick={() => setOpen(false)}
              className="flex items-center gap-3 px-3 py-2 rounded-xl text-sm font-semibold text-on-surface-variant hover:bg-surface-container hover:text-on-surface"
            >
              <span className="material-symbols-outlined text-lg">{section.icon}</span>
              <span>{labels[section.key]}</span>
            </Link>
          ))}

          {signOutFailed && (
            <p role="alert" className="px-3 pt-2 text-xs text-error">{labels.signOutFailed}</p>
          )}
          <button
            type="button"
            role="menuitem"
            onClick={() => void signOut()}
            disabled={busy}
            className="flex items-center gap-3 px-3 py-2 mt-1 rounded-xl text-sm font-semibold text-tertiary hover:bg-tertiary/10 disabled:opacity-60"
          >
            <span aria-hidden className="material-symbols-outlined text-lg">logout</span>
            <span>{busy ? labels.signingOut : signOutFailed ? labels.retrySignOut : labels.signOut}</span>
          </button>
        </div>
      )}
    </div>
  );
}
