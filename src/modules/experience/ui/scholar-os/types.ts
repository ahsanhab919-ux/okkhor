/**
 * The Scholar OS shell's shared vocabulary: the okhor-new `ScholarOsShell` screens plus the
 * serializable props the composition root (`app/(okhor)/scholar-os/layout.tsx`) hands the client
 * island. Every field is a plain value, so no catalog or session object crosses the boundary
 * (`ADR-002`).
 */

/** The six workspace screens the shell navigates between (okhor-new `activeScreen`). */
export type ScholarOsScreen =
  | "analytics"
  | "creator-studio"
  | "repository"
  | "revenue"
  | "wallet"
  | "permissions";

/** The nav order (okhor-new `SIDEBAR_ITEMS`), which also drives the mobile bottom bar. */
export const SCHOLAR_OS_SCREENS: readonly ScholarOsScreen[] = [
  "analytics",
  "creator-studio",
  "repository",
  "revenue",
  "wallet",
  "permissions",
];

/** The Material Symbols ligature per screen (okhor-new `SIDEBAR_ITEMS[].icon`). */
export const SCHOLAR_OS_SCREEN_ICONS: Record<ScholarOsScreen, string> = {
  analytics: "dashboard",
  "creator-studio": "video_library",
  repository: "database",
  revenue: "payments",
  wallet: "account_balance_wallet",
  permissions: "admin_panel_settings",
};

/** The value the sidebar logo mark renders (okhor-new `sidebarIcon` default). */
export const SCHOLAR_OS_SIDEBAR_ICON = "terminal";

/** Narrows a route segment to a known screen, so an unknown `/scholar-os/*` path can 404. */
export function isScholarOsScreen(value: string): value is ScholarOsScreen {
  return (SCHOLAR_OS_SCREENS as readonly string[]).includes(value);
}

/** One sidebar / bottom-bar entry: the screen, its real route, and its localized copy. */
export type ScholarOsNavItem = {
  screen: ScholarOsScreen;
  href: string;
  label: string;
  shortLabel: string;
  icon: string;
};

/** One sticky-header tab (okhor-new `TOP_TABS`). */
export type ScholarOsTab = {
  screen: ScholarOsScreen;
  href: string;
  label: string;
};

/** The chrome copy, resolved in the active locale at the composition root. */
export type ScholarOsShellLabels = {
  sidebarTitle: string;
  sidebarSubtitle: string;
  brand: string;
  /** The sidebar logo mark's Material Symbols ligature (not copy, but bundled with the labels). */
  sidebarIcon: string;
  returnToArchiveTitle: string;
  newUpload: string;
  masterArchive: string;
  support: string;
  exit: string;
  backToArchive: string;
  openMenu: string;
  toggleTheme: string;
  toggleThemeTitle: string;
  notifications: string;
  settings: string;
  openProfile: string;
  dismissToast: string;
  supportToast: string;
};

/** The signed-in member, flattened to display strings (okhor-new `user.name` / `user.tier`). */
export type ScholarOsViewer = {
  name: string;
  initials: string;
  tierBadge: string;
};
