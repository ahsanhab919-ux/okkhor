"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

import { localizePath, parseLocaleFromPath } from "@/src/modules/platform/domain/locale-path";

import { ScholarOsChromeProvider } from "../scholar-os/scholar-os-chrome";
import {
  ScholarOsToastContainer,
  type ScholarOsToast,
  type ScholarOsToastTone,
} from "../scholar-os/toast-container";

import type { AccountMenuLabels } from "./account/account-labels";
import { GlobalSearchOverlay, type QuickDestinationLabels } from "./global-search-overlay";
import { KeyboardShortcutsOverlay } from "./keyboard-shortcuts-overlay";
import { ChromeBar } from "./primitives/chrome";
import { prefersDarkScheme, resolveTheme, writeThemeCookie, type ShellTheme } from "./theme";
import {
  type PlanLabels,
  useViewerChrome,
  ViewerChrome,
  ViewerChromeProvider,
} from "./viewer-chrome";
import { applyViewerPreferences, readViewerPreferences } from "./viewer-preferences";

export type ConsumerShellLabels = {
  home: string;
  watch: string;
  scholars: string;
  community: string;
  sessions: string;
  library: string;
  quickDestinations?: QuickDestinationLabels;
};

const DEFAULT_SHELL_LABELS: ConsumerShellLabels = {
  home: "Home",
  watch: "Watch",
  scholars: "Scholars",
  community: "Community",
  sessions: "Sessions",
  library: "Library",
};

/**
 * The page field behind the consumer chrome. `"light"` (the default) is the light `bg-surface`
 * paper every archive route reads on. `"product"` paints the Disney+ dark field — `bg-surface` under
 * `.dark`, so `--okkhor-surface` resolves to `#040714` — which the account hub opts into: the nav,
 * the sticky bar and the page content then read as one flat dark surface instead of a dark panel
 * inset in a light page (`disney-surfaces-netflix-flow` design §3.3).
 */
export type ShellPalette = "light" | "product";

/*
 * The Phase 1 header destinations, in display order. `requiresAuth` is the state gate: a guest sees
 * `Watch` and `Community`, and signed-in members see `Home`, `Watch`, `Community`, and `Library`.
 * Sessions and Scholars are deferred to Phase 2 (routes remain intact, hidden from consumer nav).
 */
const NAV_LINKS: readonly {
  href: string;
  labelKey: Exclude<keyof ConsumerShellLabels, "quickDestinations">;
  icon: string;
  requiresAuth: boolean;
}[] = [
  { href: "/home", labelKey: "home", icon: "home", requiresAuth: true },
  { href: "/archive", labelKey: "watch", icon: "play_circle", requiresAuth: false },
  { href: "/community", labelKey: "community", icon: "forum", requiresAuth: false },
  { href: "/library", labelKey: "library", icon: "bookmark", requiresAuth: true },
];

const TOAST_DURATION_MS = 4000;

/*
 * The brand lockup (brand-kit `D2`) — the outlined বাংলা `অ` mark + the `Okkhor` wordmark, inlined
 * from `public/brand/okkhor-lockup-horizontal.svg` so the two fills ride the `--okkhor-*` tokens
 * (mark = `fill-primary`, wordmark = `fill-on-surface`). Inlining — rather than an `<img>` — is what
 * keeps the same master legible on both the light paper and the dark terminal with no second asset;
 * the vector data is the master's, nothing is redrawn.
 */
function OkkhorBrandLockup({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 9446 1500" role="img" aria-label="Okkhor" className={className}>
      <path
        className="fill-primary"
        transform="translate(0 1410) scale(2)"
        d="M846 0L730 0L730 -6Q730 -139 612 -139L565 -139Q490 -62 366 -62Q233 -62 152.5 -142.5Q72 -223 72 -372Q72 -422 78 -468L191 -468Q184 -422 184 -371Q184 -270 232.5 -216.5Q281 -163 363 -163Q440 -163 480.5 -208.5Q521 -254 521 -325Q521 -368 504.5 -395.5Q488 -423 454 -423Q426 -423 410 -402Q394 -381 394 -348Q394 -315 404 -285L303 -285Q288 -318 288 -362Q288 -432 332 -475Q376 -518 450 -518Q535 -518 586 -462Q637 -406 637 -323Q637 -278 623 -234Q697 -234 730 -186L730 -565L0 -565L0 -660L941 -660L941 -565L846 -565Z"
      />
      <path
        className="fill-on-surface"
        transform="translate(2482 1500)"
        d="M698 0Q482 0 325.5 -94Q169 -188 84.5 -357Q0 -526 0 -750Q0 -974 84.5 -1143Q169 -1312 325.5 -1406Q482 -1500 698 -1500Q914 -1500 1070.5 -1406Q1227 -1312 1311.5 -1143Q1396 -974 1396 -750Q1396 -526 1311.5 -357Q1227 -188 1070.5 -94Q914 0 698 0M698 -256Q835 -254 926 -315Q1017 -376 1062.5 -488Q1108 -600 1108 -750Q1108 -900 1062.5 -1010Q1017 -1120 926 -1181Q835 -1242 698 -1244Q561 -1246 470 -1185Q379 -1124 333.5 -1012Q288 -900 288 -750Q288 -600 333.5 -490Q379 -380 470 -319Q561 -258 698 -256M1594 -30L1596 -1470L1872 -1470L1872 -590L2238 -1110L2574 -1110L2184 -570L2600 -30L2246 -30L1872 -550L1872 -30M2698 -30L2700 -1470L2976 -1470L2976 -590L3342 -1110L3678 -1110L3288 -570L3704 -30L3350 -30L2976 -550L2976 -30M4540 -30L4540 -540Q4540 -577 4536 -634.5Q4532 -692 4511 -750Q4490 -808 4442.5 -847Q4395 -886 4308 -886Q4273 -886 4233 -875Q4193 -864 4158 -832.5Q4123 -801 4100.5 -740Q4078 -679 4078 -578L3922 -652Q3922 -780 3974 -892Q4026 -1004 4130.5 -1073Q4235 -1142 4394 -1142Q4521 -1142 4601 -1099Q4681 -1056 4725.5 -990Q4770 -924 4789 -852.5Q4808 -781 4812 -722Q4816 -663 4816 -636L4816 -30M3802 -30L3802 -1470L4044 -1470L4044 -730L4078 -730L4078 -30M5562 0Q5399 0 5276 -73Q5153 -146 5084.5 -274.5Q5016 -403 5016 -570Q5016 -739 5086 -867.5Q5156 -996 5279 -1068Q5402 -1140 5562 -1140Q5725 -1140 5848.5 -1067Q5972 -994 6041 -865.5Q6110 -737 6110 -570Q6110 -402 6040.5 -273.5Q5971 -145 5847.5 -72.5Q5724 0 5562 0M5562 -254Q5693 -254 5757.5 -342.5Q5822 -431 5822 -570Q5822 -714 5756.5 -800Q5691 -886 5562 -886Q5473 -886 5416 -846Q5359 -806 5331.5 -735Q5304 -664 5304 -570Q5304 -425 5369.5 -339.5Q5435 -254 5562 -254M6330 -30L6330 -1110L6570 -1110L6570 -846L6544 -880Q6565 -936 6600 -982Q6635 -1028 6686 -1058Q6725 -1082 6771 -1095.5Q6817 -1109 6866 -1112.5Q6915 -1116 6964 -1110L6964 -856Q6919 -870 6859.5 -865.5Q6800 -861 6752 -838Q6704 -816 6671 -779.5Q6638 -743 6621 -693.5Q6604 -644 6604 -582L6604 -30Z"
      />
    </svg>
  );
}

/** The compact `অ` mark alone (brand-kit `D2`), for the mobile navigation. */
function OkkhorBrandMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 941 660" role="img" aria-label="Okkhor" className={className}>
      <path
        className="fill-primary"
        transform="translate(0 660)"
        d="M846 0L730 0L730 -6Q730 -139 612 -139L565 -139Q490 -62 366 -62Q233 -62 152.5 -142.5Q72 -223 72 -372Q72 -422 78 -468L191 -468Q184 -422 184 -371Q184 -270 232.5 -216.5Q281 -163 363 -163Q440 -163 480.5 -208.5Q521 -254 521 -325Q521 -368 504.5 -395.5Q488 -423 454 -423Q426 -423 410 -402Q394 -381 394 -348Q394 -315 404 -285L303 -285Q288 -318 288 -362Q288 -432 332 -475Q376 -518 450 -518Q535 -518 586 -462Q637 -406 637 -323Q637 -278 623 -234Q697 -234 730 -186L730 -565L0 -565L0 -660L941 -660L941 -565L846 -565Z"
      />
    </svg>
  );
}

/**
 * The cached consumer chrome (`cacheable-public-surface.md` §7.3, `ADR-012` 2c). It renders only
 * locale-derived copy and the `<ViewerChrome/>` island — never a per-request read — so every page
 * through it is byte-identical per (path, locale) pair. The island owns every viewer-dependent value
 * (identity, unread badge, plan label, scholar/admin affordances, the Sign In switch) and the theme
 * is applied by the pre-paint script, so this body no longer varies by a session cookie.
 *
 * The provider wraps the body so the header cluster and the theme toggle share exactly one
 * `/api/viewer` read.
 */
export function OkkhorConsumerShell({
  labels,
  planLabels,
  accountMenuLabels,
  heroOverlay = false,
  palette = "light",
  children,
}: {
  labels?: Partial<ConsumerShellLabels>;
  planLabels: PlanLabels;
  accountMenuLabels?: AccountMenuLabels;
  /**
   * When true (the marketing landing), the header starts transparent over the hero and solidifies
   * on scroll — the Netflix-style scroll-aware bar. Every other consumer page keeps the solid bar.
   */
  heroOverlay?: boolean;
  /**
   * The page field (see `ShellPalette`). The account hub passes `"product"` so its nav, sticky bar
   * and content share one flat Disney+ dark surface instead of a dark panel inset in a light page.
   */
  palette?: ShellPalette;
  children: ReactNode;
}) {
  return (
    <ViewerChromeProvider>
      <ConsumerShellBody
        labels={labels}
        planLabels={planLabels}
        accountMenuLabels={accountMenuLabels}
        heroOverlay={heroOverlay}
        palette={palette}
      >
        {children}
      </ConsumerShellBody>
    </ViewerChromeProvider>
  );
}

function ConsumerShellBody({
  labels: labelOverrides,
  planLabels,
  accountMenuLabels,
  heroOverlay = false,
  palette = "light",
  children,
}: {
  labels?: Partial<ConsumerShellLabels>;
  planLabels: PlanLabels;
  accountMenuLabels?: AccountMenuLabels;
  heroOverlay?: boolean;
  palette?: ShellPalette;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const locale = parseLocaleFromPath(pathname) ?? "en";
  const router = useRouter();
  const labels: ConsumerShellLabels = { ...DEFAULT_SHELL_LABELS, ...labelOverrides };
  const { viewer } = useViewerChrome();
  const viewerId = viewer?.id ?? null;
  // The state gate: a guest sees the public links only, and the member links join once the viewer
  // island resolves — the same bounded swap the header cluster already does (`ADR-012` 2c). The
  // server render is always the guest set, so the cached shell markup stays request-independent.
  const navLinks = NAV_LINKS.filter((item) => !item.requiresAuth || Boolean(viewer));
  const [theme, setTheme] = useState<ShellTheme>("dark");
  const [scrolled, setScrolled] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isMobileViewport, setIsMobileViewport] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return;
    }
    const mq = window.matchMedia("(max-width: 767px)");
    const sync = () => setIsMobileViewport(mq.matches);
    sync();
    mq.addEventListener?.("change", sync);
    return () => mq.removeEventListener?.("change", sync);
  }, []);
  const [searchOpen, setSearchOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [toasts, setToasts] = useState<ScholarOsToast[]>([]);
  const toastId = useRef(0);
  const gPrefixRef = useRef(false);

  // The pre-paint script already set the class on `<html>`; sync the toggle to it after mount.
  useEffect(() => {
    setTheme(document.documentElement.classList.contains("dark") ? "dark" : "light");
  }, []);

  // The pre-paint script only knows the cookie (theme) and the localStorage mirror (font size), so
  // once the member resolves this reconciles the paint with their stored preferences — the theme,
  // the base font size, and the screen-reader primitives all become real here rather than inert
  // (`settings-slice.md` §4). One bounded read, the same class of late-arriving island as the
  // viewer cluster itself; a guest never fetches.
  useEffect(() => {
    if (!viewerId) return;

    const controller = new AbortController();

    void (async () => {
      try {
        const response = await fetch("/api/settings", {
          credentials: "include",
          signal: controller.signal,
        });
        if (!response.ok) return;

        const preferences = readViewerPreferences(await response.json());
        applyViewerPreferences(preferences);
        writeThemeCookie(preferences.theme);
        setTheme(preferences.theme);
      } catch {
        // Offline or aborted: keep whatever the pre-paint script painted.
      }
    })();

    return () => controller.abort();
  }, [viewerId]);

  // The scroll-aware header (marketing landing only): transparent at the top of the page, solid
  // once the reader scrolls past the hero. No listener is attached on the other consumer pages.
  useEffect(() => {
    if (!heroOverlay) {
      return;
    }

    function handleScroll() {
      setScrolled(window.scrollY > 8);
    }

    handleScroll();
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, [heroOverlay]);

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

      // A bare '/' opens the search overlay — the same '/'-to-search convention the archive page's
      // own field used to advertise. The header magnifier is now the single search affordance, so
      // the shortcut lives here with the overlay rather than on any one page.
      if (event.key === "/" && !event.metaKey && !event.ctrlKey && !event.altKey) {
        event.preventDefault();
        setSearchOpen(true);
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
        else if (key === "h") router.push("/");
        else if (key === "c") router.push("/community");
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [router]);

  function toggleTheme() {
    // Flip against the *resolved* theme, so a member on "system" toggles away from what they see
    // rather than from the literal string.
    const next: ShellTheme = resolveTheme(theme, prefersDarkScheme()) === "dark" ? "light" : "dark";
    setTheme(next);
    document.documentElement.classList.toggle("dark", next === "dark");
    writeThemeCookie(next);

    if (viewer) {
      void fetch("/api/settings", {
        method: "PATCH",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ theme: next }),
      }).catch(() => {});
    }
  }

  // The page field: the landing's black canvas, the account hub's flat Disney+ dark field, or the
  // default light paper. `palette="product"` pairs `.dark` with `bg-surface` so the whole page —
  // bar, nav and content — is one continuous `#040714`.
  const surfaceClass = heroOverlay
    ? "dark bg-black"
    : palette === "product"
      ? "dark bg-surface"
      : "bg-surface";

  return (
    <div className={`okhor-shell min-h-screen min-h-dvh text-on-surface flex flex-col ${surfaceClass}`}>
      {/* WCAG 2.4.1 bypass block: first focusable element, visible only on focus. */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[100] focus:rounded-lg focus:bg-primary focus:px-4 focus:py-3 focus:text-sm focus:font-bold focus:text-on-primary"
      >
        Skip to main content
      </a>
      {/* Top Glassmorphic Bar */}
      <ChromeBar
        overlay={heroOverlay && !scrolled}
        immersive={heroOverlay}
        leading={
          // The marketing landing drops the mobile menu entirely (its nav is removed below), so the
          // bar is just the brand + Sign In. On `<md` phones, the Netflix-style bottom tab bar
          // already carries primary navigation, so the hamburger only appears on `md` tablet widths
          // where neither the bottom tab bar nor the `lg:` desktop nav is shown.
          heroOverlay ? undefined : (
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Open navigation menu"
              className="hidden md:inline-flex lg:hidden min-h-11 min-w-11 items-center justify-center rounded-lg p-2 text-on-surface-variant hover:bg-surface-container-high"
            >
              <span className="material-symbols-outlined">menu</span>
            </button>
          )
        }
        brand={
          <Link href="/" className="flex min-h-11 min-w-11 items-center shrink-0" aria-label="Okkhor — home">
            {heroOverlay ? (
              <>
                <OkkhorBrandMark className="h-6 w-auto min-[320px]:hidden" />
                <OkkhorBrandLockup className="hidden min-[320px]:block h-6 w-auto sm:h-7" />
              </>
            ) : (
              <>
                <OkkhorBrandMark className="h-6 w-auto sm:hidden" />
                <OkkhorBrandLockup className="hidden sm:block h-7 w-auto" />
              </>
            )}
          </Link>
        }
        nav={
          // The marketing landing carries no header nav — the hero and the ranked shelf do the way-
          // finding, so the bar stays as quiet as Netflix's signed-out billboard.
          heroOverlay ? undefined : (
            <>
              {navLinks.map((item) => {
                const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`inline-flex items-center min-h-11 px-3 py-1.5 rounded-lg font-headline text-xs font-semibold transition-colors ${
                      active
                        ? "bg-primary/15 text-primary"
                        : "text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high"
                    }`}
                  >
                    {labels[item.labelKey]}
                  </Link>
                );
              })}
            </>
          )
        }
        actions={
          // The marketing landing keeps only the viewer cluster (Sign In / account) — no search,
          // keyboard-shortcuts, or theme toggle, and `minimal` drops the "Go Premium" link too.
          heroOverlay ? (
            <div className="flex items-center gap-4">
              <Link
                href={localizePath(locale, "/archive")}
                className="inline-flex min-h-11 min-w-11 items-center justify-center text-xs sm:text-sm font-semibold text-white/75 hover:text-white transition-colors"
              >
                {labels.watch}
              </Link>
              <ViewerChrome
                accountMenuLabels={accountMenuLabels}
                planLabels={planLabels}
                signInLabel={locale === "bn" ? "সাইন ইন" : "Sign In"}
                minimal
              />
            </div>
          ) : (
            <>
              {/* Netflix and Disney+ both keep a *single* search affordance in the bar — an
                  icon-only magnifier — rather than a second search field. The old pill ("Search
                  archive… ⌘K") read as a duplicate of the archive page's own search bar. The ⌘K
                  shortcut still opens the overlay. */}
              <button
                type="button"
                onClick={() => setSearchOpen(true)}
                aria-label="Search archive"
                title="Search archive (⌘K)"
                className="inline-flex min-h-11 min-w-11 items-center justify-center p-2 rounded-full text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors"
              >
                <span className="material-symbols-outlined text-xl">search</span>
              </button>

              <button
                type="button"
                onClick={() => setShortcutsOpen(true)}
                aria-label="Keyboard shortcuts"
                className="hidden md:inline-flex min-h-11 min-w-11 items-center justify-center p-2 rounded-full text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors"
              >
                <span className="material-symbols-outlined text-xl">keyboard</span>
              </button>

              <button
                type="button"
                onClick={toggleTheme}
                aria-label="Toggle archive theme"
                className="inline-flex min-h-11 min-w-11 items-center justify-center p-2 rounded-full text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors"
              >
                <span className="material-symbols-outlined text-xl">
                  {theme === "dark" ? "light_mode" : "dark_mode"}
                </span>
              </button>

              <ViewerChrome
                accountMenuLabels={accountMenuLabels}
                planLabels={planLabels}
                signInLabel={locale === "bn" ? "সাইন ইন" : "Sign In"}
              />
            </>
          )
        }
      />

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden bg-black/65 backdrop-blur-sm flex"
          onClick={() => setMobileMenuOpen(false)}
        >
          <div
            className="w-64 max-w-[85vw] bg-surface-container-lowest h-full max-h-dvh overflow-y-auto p-5 flex flex-col gap-2 border-r border-outline-variant/25"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-3">
              <OkkhorBrandMark className="h-6 w-auto" />
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="inline-flex min-h-11 min-w-11 items-center justify-center text-on-surface-variant"
                aria-label="Close menu"
              >
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>
            {navLinks.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileMenuOpen(false)}
                className="flex items-center gap-3 min-h-11 px-3 py-2.5 rounded-xl text-sm font-semibold text-on-surface-variant hover:bg-surface-container hover:text-on-surface"
              >
                <span className="material-symbols-outlined text-lg">{item.icon}</span>
                <span>{labels[item.labelKey]}</span>
              </Link>
            ))}
          </div>
        </div>
      )}

      {/* Main Content — the marketing landing is edge-to-edge (the dark canvas runs to the frame,
          Netflix-style); every other surface keeps the inset, readable column. */}
      <main
        id="main-content"
        tabIndex={-1}
        className={
          heroOverlay
            ? "flex-1 w-full"
            : "flex-1 w-full max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-[calc(6rem+env(safe-area-inset-bottom))] [@media(orientation:landscape)_and_(max-height:450px)]:pb-6 sm:pt-8 md:pb-8"
        }
      >
        <ScholarOsChromeProvider showToast={showToast}>{children}</ScholarOsChromeProvider>
      </main>

      {/* Mobile Bottom Navigation Bar (Netflix 3-tab "My Okkhor" pattern) — mounted only on mobile
          viewports so desktop & assistive-tech trees never receive duplicate navigation landmarks.
          Guests see Home | Watch | My Okkhor (zero duplicate Sign In, which lives in the header);
          signed-in members see Home | Watch | My Okkhor with their avatar initials. */}
      {!heroOverlay && isMobileViewport && (
        <nav
          aria-label="Mobile navigation"
          className="fixed inset-x-0 bottom-0 z-40 flex items-center justify-around border-t border-outline-variant/25 bg-surface-container-lowest/95 px-2 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] pl-[max(0.5rem,env(safe-area-inset-left))] pr-[max(0.5rem,env(safe-area-inset-right))] backdrop-blur-md md:hidden [@media(orientation:landscape)_and_(max-height:450px)]:hidden"
        >
          {(viewer
            ? [
                { href: localizePath(locale, "/home"), match: "/home", label: labels.home, icon: "home", avatarInitials: undefined },
                { href: localizePath(locale, "/archive"), match: "/archive", label: labels.watch, icon: "play_circle", avatarInitials: undefined },
                { href: localizePath(locale, "/library"), match: "/library", label: "My Okkhor", icon: "person", avatarInitials: viewer.initials },
              ]
            : [
                { href: localizePath(locale, "/"), match: "/", label: labels.home, icon: "home", avatarInitials: undefined },
                { href: localizePath(locale, "/archive"), match: "/archive", label: labels.watch, icon: "play_circle", avatarInitials: undefined },
                { href: localizePath(locale, "/library"), match: "/library", label: "My Okkhor", icon: "person", avatarInitials: undefined },
              ]
          ).map((item) => {
            const active =
              pathname === item.href ||
              (item.match !== "/" &&
                (pathname.endsWith(item.match) ||
                  (item.match === "/library" &&
                    (pathname.includes("/account") || pathname.includes("/profiles")))));
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex min-h-11 min-w-11 flex-col items-center justify-center gap-0.5 rounded-lg px-3 py-1 text-[11px] font-semibold leading-tight transition-colors ${
                  active ? "text-primary" : "text-on-surface-variant hover:text-on-surface"
                }`}
              >
                {item.avatarInitials ? (
                  <span
                    aria-hidden
                    className={`inline-flex h-5 w-5 items-center justify-center rounded-md text-[10px] font-extrabold tracking-tight ${
                      active
                        ? "bg-primary text-on-primary ring-2 ring-primary/40"
                        : "bg-primary/20 text-primary"
                    }`}
                  >
                    {item.avatarInitials}
                  </span>
                ) : (
                  <span aria-hidden className="material-symbols-outlined text-xl">
                    {item.icon}
                  </span>
                )}
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      )}

      <GlobalSearchOverlay
          open={searchOpen}
          onClose={() => setSearchOpen(false)}
          quickDestinationLabels={labels.quickDestinations}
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
