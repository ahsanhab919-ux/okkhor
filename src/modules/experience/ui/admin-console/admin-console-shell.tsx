"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useRef, useState, type ReactNode } from "react";

import type { AdminShellLabels } from "@/app/(okhor)/okhor-copy";
import type { Locale } from "@/src/modules/experience/i18n/locale";
import { LocaleSwitch } from "@/src/modules/experience/ui/locale-switch";

import { ScholarAvatar } from "../scholar-os/scholar-avatar";
import { ScholarOsChromeProvider } from "../scholar-os/scholar-os-chrome";
import {
  ScholarOsToastContainer,
  type ScholarOsToast,
  type ScholarOsToastTone,
} from "../scholar-os/toast-container";

export const ADMIN_CONSOLE_NAV = [
  { href: "/admin-console", label: "Overview", icon: "dashboard", exact: true },
  { href: "/admin-console/users", label: "Users & Roles", icon: "group", exact: false },
  { href: "/admin-console/scholars", label: "Scholars", icon: "verified_user", exact: false },
  { href: "/admin-console/content", label: "Content Review", icon: "fact_check", exact: false },
  { href: "/admin-console/upload", label: "Bulk Upload (R2)", icon: "cloud_upload", exact: false },
  { href: "/admin-console/payments", label: "Payments Ledger", icon: "payments", exact: false },
  { href: "/admin-console/analytics", label: "Analytics", icon: "analytics", exact: false },
  { href: "/admin-console/communications", label: "Communications", icon: "campaign", exact: false },
  { href: "/admin-console/tasks", label: "Task Delegation", icon: "task_alt", exact: false },
  { href: "/admin-console/permissions", label: "Permissions & RBAC", icon: "admin_panel_settings", exact: false },
  { href: "/admin-console/settings", label: "System Settings", icon: "settings", exact: false },
] as const;

const TOAST_DURATION_MS = 4000;

/**
 * Ported `okhor-new` `AdminPanelShell` in Tailwind 4 (`app/(okhor)`), strictly gated to platform
 * administrators by `app/(okhor)/admin-console/layout.tsx`.
 */
export function AdminConsoleShell({
  viewerName,
  viewerInitials,
  theme: initialTheme,
  locale = "en",
  labels,
  children,
}: {
  viewerName: string;
  viewerInitials: string;
  theme: "dark" | "light";
  locale?: Locale;
  labels?: AdminShellLabels;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const [theme, setTheme] = useState<"dark" | "light">(initialTheme);
  const [menuOpen, setMenuOpen] = useState(false);
  const [toasts, setToasts] = useState<ScholarOsToast[]>([]);
  const toastId = useRef(0);

  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const showToast = useCallback(
    (message: string, tone: ScholarOsToastTone) => {
      toastId.current += 1;
      const id = toastId.current;
      setToasts((prev) => [...prev, { id, message, tone }]);
      setTimeout(() => dismissToast(id), TOAST_DURATION_MS);
    },
    [dismissToast],
  );

  function toggleTheme() {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    void fetch("/api/settings", {
      method: "PATCH",
      credentials: "include",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ theme: next }),
    }).catch(() => {});
  }

  function isActive(href: string, exact: boolean): boolean {
    if (exact) {
      return pathname === href;
    }

    return pathname === href || pathname.startsWith(`${href}/`);
  }

  return (
    <div
      className={`${theme === "dark" ? "dark " : ""}okhor-shell min-h-screen bg-surface text-on-surface flex`}
    >
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex flex-col w-64 shrink-0 sticky top-0 h-screen bg-surface-container-lowest border-r border-outline-variant/20 py-5 px-4 gap-3 z-40">
        <Link href="/admin-console" className="flex items-center gap-3 px-2 mb-1">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-tertiary-container to-tertiary flex items-center justify-center shadow-md shadow-tertiary/15 shrink-0">
            <span className="material-symbols-outlined material-symbols-filled text-on-tertiary text-xl">
              admin_panel_settings
            </span>
          </div>
          <div className="min-w-0">
            <div className="text-base font-extrabold font-headline text-on-surface leading-none truncate">
              {labels?.brandTitle ?? "Okkhor Admin"}
            </div>
            <div className="text-[10px] uppercase tracking-widest text-tertiary font-bold mt-1 truncate">
              {labels?.brandSubtitle ?? "Governance Console"}
            </div>
          </div>
        </Link>

        <nav className="flex flex-col gap-1 flex-1 overflow-y-auto custom-scrollbar">
          {ADMIN_CONSOLE_NAV.map((item) => {
            const active = isActive(item.href, item.exact);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-3 px-3 py-2 rounded-xl font-headline text-xs transition-all ${
                  active
                    ? "bg-surface-container text-primary font-bold border border-primary/20"
                    : "text-on-surface-variant hover:bg-surface-container hover:text-on-surface font-medium"
                }`}
              >
                <span
                  className={`material-symbols-outlined text-lg ${
                    active ? "material-symbols-filled text-primary" : ""
                  }`}
                >
                  {item.icon}
                </span>
                <span className="truncate">{labels?.nav[item.href] ?? item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="pt-3 border-t border-outline-variant/15 space-y-1">
          <Link
            href="/scholar-os"
            className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-on-surface-variant hover:bg-surface-container hover:text-primary"
          >
            <span className="material-symbols-outlined text-lg">terminal</span>
            <span>{labels?.scholarOs ?? "Scholar OS"}</span>
          </Link>
          <Link
            href="/archive"
            className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-on-surface-variant hover:bg-surface-container hover:text-on-surface"
          >
            <span className="material-symbols-outlined text-lg">auto_stories</span>
            <span>{labels?.masterArchive ?? "Master Archive"}</span>
          </Link>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {menuOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden bg-black/65 backdrop-blur-sm flex"
          onClick={() => setMenuOpen(false)}
        >
          <div
            className="w-64 bg-surface-container-lowest h-full p-5 flex flex-col gap-2 border-r border-outline-variant/25 overflow-y-auto"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-2">
              <span className="font-headline font-extrabold text-primary">
                {labels?.brandTitle ?? "Okkhor Admin"}
              </span>
              <button
                type="button"
                onClick={() => setMenuOpen(false)}
                className="p-1 text-on-surface-variant"
              >
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>
            {ADMIN_CONSOLE_NAV.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMenuOpen(false)}
                className={`flex items-center gap-3 px-3 py-2 rounded-xl text-xs font-semibold ${
                  isActive(item.href, item.exact)
                    ? "bg-surface-container text-primary font-bold"
                    : "text-on-surface-variant hover:bg-surface-container"
                }`}
              >
                <span className="material-symbols-outlined text-lg">{item.icon}</span>
                <span>{labels?.nav[item.href] ?? item.label}</span>
              </Link>
            ))}
          </div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0 bg-surface-container-low">
        <header className="sticky top-0 z-30 h-16 bg-surface/95 backdrop-blur-md border-b border-outline-variant/20 px-4 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMenuOpen(true)}
              aria-label="Open admin menu"
              className="lg:hidden p-2 rounded-lg text-on-surface-variant hover:bg-surface-container-high"
            >
              <span className="material-symbols-outlined">menu</span>
            </button>
            <span className="px-2.5 py-1 rounded-md bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 text-[11px] font-bold uppercase tracking-wider">
              {labels?.liveBadge ?? "Live Production Governance"}
            </span>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <LocaleSwitch
              current={locale}
              labels={labels?.localeSwitch ?? { label: "Language", en: "EN", bn: "বাংলা" }}
              variant="okhor"
            />
            <Link
              href="/admin"
              className="hidden sm:inline-flex px-3 py-1.5 rounded-lg bg-surface-container border border-outline-variant/25 text-xs font-semibold text-on-surface-variant hover:text-on-surface"
            >
              {labels?.legacyAdmin ?? "Legacy Admin"}
            </Link>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle console theme"
              className="p-2 rounded-full text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high"
            >
              <span className="material-symbols-outlined text-xl">
                {theme === "dark" ? "light_mode" : "dark_mode"}
              </span>
            </button>
            <Link
              href="/profile"
              className="flex items-center gap-2.5 pl-2 border-l border-outline-variant/25"
            >
              <div className="hidden sm:block text-right">
                <p className="text-xs font-bold text-on-surface leading-none">{viewerName}</p>
                <p className="text-[10px] text-tertiary font-bold mt-0.5 uppercase tracking-wider">
                  {labels?.roleBadge ?? "Administrator"}
                </p>
              </div>
              <ScholarAvatar name={viewerName} initials={viewerInitials} size="sm" />
            </Link>
          </div>
        </header>

        <main className="flex-1 p-5 sm:p-6 lg:p-8 max-w-[1400px] w-full mx-auto">
          <ScholarOsChromeProvider showToast={showToast}>{children}</ScholarOsChromeProvider>
        </main>
      </div>

      <ScholarOsToastContainer
        toasts={toasts}
        dismissLabel="Dismiss notification"
        onDismiss={dismissToast}
      />
    </div>
  );
}
