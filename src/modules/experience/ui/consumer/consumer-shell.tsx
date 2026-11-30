"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

import type { ConsumerShellLabels } from "@/app/(okhor)/okhor-copy";
import type { Locale } from "@/src/modules/experience/i18n/locale";
import { LocaleSwitch } from "@/src/modules/experience/ui/locale-switch";

import { ScholarAvatar } from "../scholar-os/scholar-avatar";
import { ScholarOsChromeProvider } from "../scholar-os/scholar-os-chrome";
import {
  ScholarOsToastContainer,
  type ScholarOsToast,
  type ScholarOsToastTone,
} from "../scholar-os/toast-container";

import { GlobalSearchOverlay } from "./global-search-overlay";
import { KeyboardShortcutsOverlay } from "./keyboard-shortcuts-overlay";

export type ConsumerShellViewer = {
  id: string;
  name: string;
  initials: string;
  roles: readonly string[];
};

const NAV_LINKS = [
  { href: "/home", label: "Home", icon: "home", requiresAuth: true },
  { href: "/archive", label: "Master Archive", icon: "auto_stories", requiresAuth: false },
  { href: "/scholars", label: "Scholars", icon: "school", requiresAuth: false },
  { href: "/community", label: "Community", icon: "forum", requiresAuth: true },
  { href: "/sessions", label: "Sessions", icon: "event", requiresAuth: true },
  { href: "/library", label: "Library", icon: "bookmark", requiresAuth: true },
] as const;

const GUEST_THEME_KEY = "okkhor_guest_theme";
const TOAST_DURATION_MS = 4000;

/**
 * Unified `okhor-new` Consumer Archive shell for `/`, `/home`, `/archive`, `/archive/[id]`, and
 * `/scholars`. Supplies Cmd+K global search, `?` shortcuts, persisted dark/light toggle, and
 * contextual entry points into Scholar OS and Admin Console.
 */
export function OkkhorConsumerShell({
  viewer,
  unreadCount,
  theme: initialTheme,
  locale = "en",
  labels,
  children,
}: {
  viewer?: ConsumerShellViewer;
  unreadCount: number;
  theme: "dark" | "light";
  locale?: Locale;
  labels?: ConsumerShellLabels;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [theme, setTheme] = useState<"dark" | "light">(initialTheme);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [isApplePlatform, setIsApplePlatform] = useState(false);
  const [toasts, setToasts] = useState<ScholarOsToast[]>([]);
  const toastId = useRef(0);
  const gPrefixRef = useRef(false);

  const isScholar =
    viewer?.roles.includes("scholar") || viewer?.roles.includes("admin") || false;
  const isAdmin = viewer?.roles.includes("admin") || false;

  useEffect(() => {
    const nav = navigator as Navigator & { userAgentData?: { platform?: string } };
    const platform = nav.userAgentData?.platform || navigator.platform || navigator.userAgent || "";
    setIsApplePlatform(/Mac|iPhone|iPad|iPod/i.test(platform));
  }, []);

  useEffect(() => {
    if (viewer) {
      return;
    }

    try {
      const stored = window.localStorage.getItem(GUEST_THEME_KEY);
      if (stored === "light" || stored === "dark") {
        setTheme(stored);
      }
    } catch {
      // Ignore storage access errors in restricted browsing contexts.
    }
  }, [viewer]);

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

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setSearchOpen(false);
        setShortcutsOpen(false);
        setMobileMenuOpen(false);
        return;
      }

      const target = event.target as HTMLElement | null;
      const isInput =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);

      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setSearchOpen((prev) => !prev);
        return;
      }

      if (isInput) {
        return;
      }

      if (event.key === "?") {
        event.preventDefault();
        setShortcutsOpen((prev) => !prev);
        return;
      }

      if (event.key.toLowerCase() === "g" && !gPrefixRef.current) {
        gPrefixRef.current = true;
        setTimeout(() => {
          gPrefixRef.current = false;
        }, 800);
        return;
      }

      if (gPrefixRef.current) {
        gPrefixRef.current = false;
        const key = event.key.toLowerCase();
        if (key === "a") router.push("/archive");
        else if (key === "h") router.push(viewer ? "/home" : "/");
        else if (key === "s") router.push("/scholars");
        else if (key === "c" && viewer) router.push("/community");
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [router, viewer]);

  function toggleTheme() {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);

    if (viewer) {
      void fetch("/api/settings", {
        method: "PATCH",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ theme: next }),
      }).catch(() => {});
    } else {
      try {
        window.localStorage.setItem(GUEST_THEME_KEY, next);
      } catch {
        // Ignore storage errors in private browsing mode.
      }
    }
  }

  return (
    <div
      className={`${theme === "dark" ? "dark " : ""}okhor-shell min-h-screen bg-surface text-on-surface flex flex-col`}
    >
      {/* Top Glassmorphic Bar */}
      <header className="sticky top-0 z-40 h-16 bg-surface/90 backdrop-blur-md border-b border-outline-variant/20 px-3 sm:px-4 lg:px-8 flex items-center justify-between gap-2 sm:gap-4">
        <div className="flex items-center gap-2 sm:gap-4 min-w-0">
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            aria-label="Open navigation menu"
            className="lg:hidden p-1.5 sm:p-2 rounded-lg text-on-surface-variant hover:bg-surface-container-high shrink-0"
          >
            <span className="material-symbols-outlined">menu</span>
          </button>

          <Link href={viewer ? "/home" : "/"} className="flex items-center gap-2 sm:gap-2.5 min-w-0 shrink-0">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-primary-container to-primary flex items-center justify-center shadow-md shadow-primary/20 shrink-0">
              <span className="material-symbols-outlined material-symbols-filled text-on-primary-container text-lg">
                auto_stories
              </span>
            </div>
            <span className="font-headline font-extrabold text-base sm:text-lg tracking-tight text-primary truncate">
              {labels?.brand ?? "Okkhor"}
            </span>
          </Link>

          <nav className="hidden lg:flex items-center gap-1 ml-2">
            {NAV_LINKS.filter((item) => !item.requiresAuth || Boolean(viewer)).map((item) => {
              const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`px-3 py-1.5 rounded-lg font-headline text-xs font-semibold transition-colors ${
                    active
                      ? "bg-primary/15 text-primary"
                      : "text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high"
                  }`}
                >
                  {labels?.nav[item.href] ?? item.label}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="flex items-center gap-1 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            className="flex items-center gap-2 p-2 md:px-3 md:py-1.5 rounded-xl bg-surface-container border border-outline-variant/25 text-xs text-on-surface-variant hover:border-primary hover:text-on-surface transition-colors"
            aria-label="Open global search"
          >
            <span className="material-symbols-outlined text-base">search</span>
            <span className="hidden md:inline">{labels?.searchPlaceholder ?? "Search archive…"}</span>
            <kbd className="hidden md:inline px-1.5 py-0.5 rounded bg-surface-container-high text-[10px] font-bold">
              {isApplePlatform ? "⌘K" : "Ctrl K"}
            </kbd>
          </button>

          {isScholar && (
            <Link
              href="/scholar-os"
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-primary/15 text-primary text-xs font-bold hover:bg-primary/25 transition-colors"
            >
              <span className="material-symbols-outlined text-base">terminal</span>
              <span>{labels?.scholarOs ?? "Scholar OS"}</span>
            </Link>
          )}

          {isAdmin && (
            <Link
              href="/admin-console"
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-tertiary/15 text-tertiary text-xs font-bold hover:bg-tertiary/25 transition-colors"
            >
              <span className="material-symbols-outlined text-base">admin_panel_settings</span>
              <span>{labels?.admin ?? "Admin"}</span>
            </Link>
          )}

          <div className="hidden sm:block">
            <LocaleSwitch
              current={locale}
              labels={labels?.localeSwitch ?? { label: "Language", en: "EN", bn: "বাংলা" }}
              variant="okhor"
            />
          </div>

          <button
            type="button"
            onClick={() => setShortcutsOpen(true)}
            aria-label="Keyboard shortcuts"
            className="hidden md:inline-flex p-2 rounded-full text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors"
          >
            <span className="material-symbols-outlined text-xl">keyboard</span>
          </button>

          <button
            type="button"
            onClick={toggleTheme}
            aria-label="Toggle archive theme"
            className="p-2 rounded-full text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors"
          >
            <span className="material-symbols-outlined text-xl">
              {theme === "dark" ? "light_mode" : "dark_mode"}
            </span>
          </button>

          {viewer ? (
            <>
              <Link
                href="/inbox"
                aria-label="Notifications"
                className="relative p-2 rounded-full text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors"
              >
                <span className="material-symbols-outlined text-xl">notifications</span>
                {unreadCount > 0 && (
                  <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-tertiary" />
                )}
              </Link>
              <Link
                href="/profile"
                className="flex items-center gap-2 pl-1.5 sm:pl-2 border-l border-outline-variant/25"
              >
                <ScholarAvatar name={viewer.name} initials={viewer.initials} size="sm" />
              </Link>
            </>
          ) : (
            <Link
              href="/auth?next=%2Fhome"
              className="px-3 sm:px-3.5 py-2 rounded-xl bg-gradient-to-br from-primary-container to-primary text-on-primary-container text-xs font-bold shadow-md shadow-primary/15 whitespace-nowrap"
            >
              {labels?.signIn ?? "Sign In"}
            </Link>
          )}
        </div>
      </header>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden bg-black/65 backdrop-blur-sm flex"
          onClick={() => setMobileMenuOpen(false)}
        >
          <div
            className="w-64 bg-surface-container-lowest h-full p-5 flex flex-col gap-2 border-r border-outline-variant/25"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-3">
              <span className="font-headline font-extrabold text-primary">
                {labels?.brand ?? "Okkhor"}
              </span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1 text-on-surface-variant"
              >
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>
            <div className="mb-2">
              <LocaleSwitch
                current={locale}
                labels={labels?.localeSwitch ?? { label: "Language", en: "EN", bn: "বাংলা" }}
                variant="okhor"
              />
            </div>
            {NAV_LINKS.filter((item) => !item.requiresAuth || Boolean(viewer)).map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileMenuOpen(false)}
                className="flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-semibold text-on-surface-variant hover:bg-surface-container hover:text-on-surface"
              >
                <span className="material-symbols-outlined text-lg">{item.icon}</span>
                <span>{labels?.nav[item.href] ?? item.label}</span>
              </Link>
            ))}
            {isScholar && (
              <Link
                href="/scholar-os"
                onClick={() => setMobileMenuOpen(false)}
                className="flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-bold text-primary bg-primary/10 mt-2"
              >
                <span className="material-symbols-outlined text-lg">terminal</span>
                <span>Scholar OS</span>
              </Link>
            )}
            {isAdmin && (
              <Link
                href="/admin-console"
                onClick={() => setMobileMenuOpen(false)}
                className="flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-bold text-tertiary bg-tertiary/10"
              >
                <span className="material-symbols-outlined text-lg">admin_panel_settings</span>
                <span>Admin Console</span>
              </Link>
            )}
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 w-full max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
        <ScholarOsChromeProvider showToast={showToast}>{children}</ScholarOsChromeProvider>
      </main>

      <GlobalSearchOverlay
        isAuthenticated={Boolean(viewer)}
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
      />
      <KeyboardShortcutsOverlay open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
      <ScholarOsToastContainer
        toasts={toasts}
        dismissLabel="Dismiss notification"
        onDismiss={dismissToast}
      />
    </div>
  );
}
