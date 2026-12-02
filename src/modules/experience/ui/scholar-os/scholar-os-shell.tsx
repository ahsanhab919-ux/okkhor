"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useRef, useState } from "react";
import type { ReactNode } from "react";

import { ScholarAvatar } from "./scholar-avatar";
import { ScholarOsChromeProvider } from "./scholar-os-chrome";
import { ScholarOsToastContainer } from "./toast-container";
import type { ScholarOsToast, ScholarOsToastTone } from "./toast-container";
import type { ScholarOsNavItem, ScholarOsShellLabels, ScholarOsTab, ScholarOsViewer } from "./types";

/**
 * The okhor-new `ScholarOsShell`, ported to Next.js. The class strings are kept verbatim from the
 * prototype so the shell renders identically; what changes is the plumbing:
 *
 * - `AppContext.navigate()` (a hash SPA router) becomes `next/link` hrefs over real routes, so the
 *   shell's nav is crawlable, shareable, and survives a reload.
 * - `AppContext`'s member/unread/theme reads become plain props resolved server-side at the
 *   composition root (`app/(okhor)/scholar-os/layout.tsx`), per `ADR-002`.
 * - the toast queue lives here (the shell is its only renderer) but is published through
 *   `ScholarOsChromeProvider`, so a screen island can raise one via `useScholarOsChrome()` exactly as
 *   the prototype's `useApp().showToast` did.
 *
 * The notifications / settings / profile affordances keep pointing at the existing legacy routes
 * until those screens are ported into the shell; only the six workspace screens have their own
 * `/scholar-os/*` routes today.
 */
const NOTIFICATIONS_HREF = "/notifications";
const SETTINGS_HREF = "/settings";
const PROFILE_HREF = "/profile";
const ARCHIVE_HREF = "/archive";
const SUPPORT_HREF = "/feedback";

/** How long a toast stays before it dismisses itself, matching the prototype's feel. */
const TOAST_DURATION_MS = 4000;

type ScholarOsShellProps = {
  /** The workspace nav in the active locale (resolved server-side), in the prototype's order. */
  navItems: ScholarOsNavItem[];
  /** The sticky-header tabs in the active locale (resolved server-side). */
  tabs: ScholarOsTab[];
  /** The shell copy in the active locale; the catalog never ships to the client. */
  labels: ScholarOsShellLabels;
  viewer: ScholarOsViewer;
  unreadCount: number;
  /** The member's persisted archive theme; `system` is resolved to `dark` at the composition root. */
  theme: "dark" | "light";
  children: ReactNode;
};

/** The nav entry whose route the current path is under, longest href first. */
function resolveActiveScreen(pathname: string, navItems: ScholarOsNavItem[]): string | undefined {
  return navItems
    .filter((item) => pathname === item.href || pathname.startsWith(`${item.href}/`))
    .sort((a, b) => b.href.length - a.href.length)[0]?.screen;
}

export function ScholarOsShell({
  navItems,
  tabs,
  labels,
  viewer,
  unreadCount,
  theme: initialTheme,
  children,
}: ScholarOsShellProps) {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const [theme, setTheme] = useState(initialTheme);
  const [toasts, setToasts] = useState<ScholarOsToast[]>([]);
  const toastId = useRef(0);

  const activeScreen = resolveActiveScreen(pathname, navItems);
  const homeHref = navItems.find((item) => item.screen === "analytics")?.href ?? ARCHIVE_HREF;
  const studioHref =
    navItems.find((item) => item.screen === "creator-studio")?.href ?? homeHref;

  const dismissToast = useCallback((id: number) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const showToast = useCallback(
    (message: string, tone: ScholarOsToastTone) => {
      toastId.current += 1;
      const id = toastId.current;

      setToasts((current) => [...current, { id, message, tone }]);
      setTimeout(() => dismissToast(id), TOAST_DURATION_MS);
    },
    [dismissToast],
  );

  function toggleTheme() {
    const next = theme === "dark" ? "light" : "dark";

    setTheme(next);

    // Fire-and-forget: the toggle is immediate, the write just makes it stick across devices.
    void fetch("/api/settings", {
      method: "PATCH",
      credentials: "include",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ theme: next }),
    }).catch((error: unknown) => {
      console.error("[settings] Could not persist the archive theme.", error);
    });
  }

  return (
    <div className={`${theme === "dark" ? "dark " : ""}okhor-shell min-h-screen bg-surface text-on-surface flex`}>
      {/* Desktop Persistent Sidebar */}
      <aside className="hidden lg:flex flex-col w-64 shrink-0 sticky top-0 h-screen bg-surface-container-lowest border-r border-outline-variant/20 py-6 px-4 gap-4 z-40">
        <Link
          href={ARCHIVE_HREF}
          className="flex items-center gap-3 px-2 mb-2 text-left group"
          title={labels.returnToArchiveTitle}
        >
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-primary-container to-primary flex items-center justify-center shadow-md shadow-primary/15 shrink-0">
            <span className="material-symbols-outlined material-symbols-filled text-on-primary-container text-xl">
              {labels.sidebarIcon}
            </span>
          </div>
          <div className="min-w-0">
            <div className="text-base font-extrabold font-headline text-primary tracking-tight leading-none truncate group-hover:underline">
              {labels.sidebarTitle}
            </div>
            <div className="text-[10px] uppercase tracking-widest text-on-surface-variant font-bold mt-1 truncate">
              {labels.sidebarSubtitle}
            </div>
          </div>
        </Link>

        <Link
          href={studioHref}
          className="w-full bg-gradient-to-br from-primary-container to-primary text-on-primary-container font-bold py-2.5 px-4 rounded-xl flex items-center justify-center gap-2 text-sm shadow-lg shadow-primary/15 hover:opacity-95 active:scale-[0.98] transition-all"
        >
          <span className="material-symbols-outlined text-lg">add_circle</span>
          <span>{labels.newUpload}</span>
        </Link>

        <nav className="flex flex-col gap-1 flex-1 overflow-y-auto custom-scrollbar pt-1">
          {navItems.map((item) => {
            const active = item.screen === activeScreen;

            return (
              <Link
                key={item.screen}
                href={item.href}
                className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl font-headline text-sm transition-all text-left ${
                  active
                    ? "bg-surface-container text-primary font-bold border border-primary/20"
                    : "text-on-surface-variant hover:bg-surface-container hover:text-on-surface font-medium"
                }`}
              >
                <span
                  className={`material-symbols-outlined text-xl ${
                    active ? "material-symbols-filled text-primary" : ""
                  }`}
                >
                  {item.icon}
                </span>
                <span>{item.label}</span>
              </Link>
            );
          })}

          <div className="my-2 border-t border-outline-variant/15" />

          <Link
            href={ARCHIVE_HREF}
            className="flex items-center gap-3 px-3.5 py-2.5 rounded-xl font-headline text-sm text-on-surface-variant hover:bg-surface-container hover:text-on-surface transition-all text-left"
          >
            <span className="material-symbols-outlined text-xl">library_books</span>
            <span>{labels.allEpisodes}</span>
          </Link>

          <Link
            href={SUPPORT_HREF}
            className="flex items-center gap-3 px-3.5 py-2.5 rounded-xl font-headline text-sm text-on-surface-variant hover:bg-surface-container hover:text-on-surface transition-all text-left"
          >
            <span className="material-symbols-outlined text-xl">help_outline</span>
            <span>{labels.support}</span>
          </Link>
        </nav>

        <div className="pt-3 border-t border-outline-variant/15">
          <Link
            href={ARCHIVE_HREF}
            className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl font-headline text-sm text-on-surface-variant hover:bg-surface-container hover:text-on-surface transition-all"
          >
            <span className="material-symbols-outlined text-xl">logout</span>
            <span>{labels.exit}</span>
          </Link>
        </div>
      </aside>

      {/* Mobile Slide-Over Drawer */}
      {menuOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden bg-black/65 backdrop-blur-sm flex"
          onClick={() => setMenuOpen(false)}
        >
          <div
            className="w-64 bg-surface-container-lowest h-full p-5 flex flex-col gap-4 border-r border-outline-variant/25"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <span className="font-headline font-extrabold text-primary text-base">
                {labels.brand}
              </span>
              <button
                type="button"
                onClick={() => setMenuOpen(false)}
                className="p-1 text-on-surface-variant hover:text-on-surface"
                aria-label="Close menu"
              >
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>
            <Link
              href={studioHref}
              onClick={() => setMenuOpen(false)}
              className="w-full bg-gradient-to-br from-primary-container to-primary text-on-primary-container font-bold py-2.5 px-4 rounded-xl flex items-center justify-center gap-2 text-sm"
            >
              <span className="material-symbols-outlined text-lg">add_circle</span>
              {labels.newUpload}
            </Link>
            <nav className="flex flex-col gap-1 flex-1">
              {navItems.map((item) => {
                const active = item.screen === activeScreen;

                return (
                  <Link
                    key={item.screen}
                    href={item.href}
                    onClick={() => setMenuOpen(false)}
                    className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm text-left ${
                      active
                        ? "bg-surface-container text-primary font-bold"
                        : "text-on-surface-variant hover:bg-surface-container"
                    }`}
                  >
                    <span className="material-symbols-outlined text-lg">{item.icon}</span>
                    {item.label}
                  </Link>
                );
              })}
              <Link
                href={ARCHIVE_HREF}
                onClick={() => setMenuOpen(false)}
                className="mt-2 flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm text-on-surface-variant hover:bg-surface-container"
              >
                <span className="material-symbols-outlined text-lg">library_books</span>
                {labels.backToArchive}
              </Link>
            </nav>
          </div>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col min-w-0 bg-surface-container-low pb-20 lg:pb-0">
        {/* Top Utility & Navigation Bar */}
        <header className="sticky top-0 z-30 h-16 bg-surface/95 backdrop-blur-md border-b border-outline-variant/20 px-4 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <button
              type="button"
              onClick={() => setMenuOpen(true)}
              aria-label={labels.openMenu}
              className="lg:hidden p-2 rounded-lg text-on-surface-variant hover:bg-surface-container-high"
            >
              <span className="material-symbols-outlined">menu</span>
            </button>

            <Link
              href={homeHref}
              className="font-headline font-extrabold text-lg text-primary tracking-tight shrink-0"
            >
              {labels.brand}
            </Link>

            <nav className="hidden xl:flex items-center gap-1 ml-2">
              {tabs.map((tab) => {
                const active = tab.screen === activeScreen;

                return (
                  <Link
                    key={tab.screen}
                    href={tab.href}
                    className={`px-3 py-1.5 rounded-lg font-headline text-xs font-semibold transition-colors ${
                      active
                        ? "bg-primary/15 text-primary"
                        : "text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high"
                    }`}
                  >
                    {tab.label}
                  </Link>
                );
              })}
            </nav>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={labels.toggleTheme}
              title={labels.toggleThemeTitle}
              className="p-2 rounded-full text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors"
            >
              <span className="material-symbols-outlined text-xl">
                {theme === "dark" ? "light_mode" : "dark_mode"}
              </span>
            </button>
            <Link
              href={NOTIFICATIONS_HREF}
              aria-label={labels.notifications}
              className="relative p-2 rounded-full text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors"
            >
              <span className="material-symbols-outlined text-xl">notifications</span>
              {unreadCount > 0 && (
                <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-tertiary" />
              )}
            </Link>
            <Link
              href={SETTINGS_HREF}
              aria-label={labels.settings}
              className="p-2 rounded-full text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors"
            >
              <span className="material-symbols-outlined text-xl">settings</span>
            </Link>
            <Link
              href={PROFILE_HREF}
              className="flex items-center gap-2.5 pl-2 border-l border-outline-variant/25 text-left"
              title={labels.openProfile}
            >
              <div className="hidden sm:block text-right">
                <p className="text-xs font-bold text-on-surface leading-none">{viewer.name}</p>
                <p className="text-[10px] text-primary font-bold mt-0.5 uppercase tracking-wider">
                  {viewer.tierBadge}
                </p>
              </div>
              <ScholarAvatar name={viewer.name} initials={viewer.initials} size="sm" />
            </Link>
          </div>
        </header>

        {/* Page Content */}
        <main className="flex-1 p-5 sm:p-6 lg:p-8 max-w-[1400px] w-full mx-auto">
          <ScholarOsChromeProvider showToast={showToast}>{children}</ScholarOsChromeProvider>
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-40 h-16 bg-surface-container-lowest/95 backdrop-blur-md border-t border-outline-variant/20 flex items-center justify-around px-2">
        {navItems.map((item) => {
          const active = item.screen === activeScreen;

          return (
            <Link
              key={item.screen}
              href={item.href}
              className={`flex flex-col items-center gap-0.5 px-2 py-1 rounded-lg ${
                active ? "text-primary" : "text-on-surface-variant"
              }`}
            >
              <span
                className={`material-symbols-outlined text-xl ${
                  active ? "material-symbols-filled" : ""
                }`}
              >
                {item.icon}
              </span>
              <span className="text-[10px] font-semibold">{item.shortLabel}</span>
            </Link>
          );
        })}
      </nav>

      <ScholarOsToastContainer
        toasts={toasts}
        dismissLabel={labels.dismissToast}
        onDismiss={dismissToast}
      />
    </div>
  );
}
