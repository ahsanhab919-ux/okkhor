/**
 * The console nav, as data. It lives in its own server-safe module — never inside the `"use client"`
 * shell — because `app/(staff)/admin-console/layout.tsx` filters it on the server: a value imported
 * across a client boundary into a server component arrives as a client-reference proxy, not the
 * array, and `visibleConsoleNav` would throw `nav.filter is not a function` on it.
 */
export const ADMIN_CONSOLE_NAV = [
  { href: "/admin-console", label: "Overview", icon: "dashboard", exact: true },
  { href: "/admin-console/users", label: "Users & Roles", icon: "group", exact: false },
  { href: "/admin-console/scholars", label: "Scholars", icon: "verified_user", exact: false },
  { href: "/admin-console/content", label: "Content Review", icon: "fact_check", exact: false },
  { href: "/admin-console/community", label: "Community", icon: "forum", exact: false },
  { href: "/admin-console/episodes", label: "Episodes", icon: "play_circle", exact: false },
  { href: "/admin-console/video", label: "Video Studio", icon: "movie", exact: false },
  { href: "/admin-console/curriculum", label: "Curriculum", icon: "menu_book", exact: false },
  { href: "/admin-console/upload", label: "Bulk Upload (R2)", icon: "cloud_upload", exact: false },
  { href: "/admin-console/payments", label: "Payments Ledger", icon: "payments", exact: false },
  { href: "/admin-console/membership-payments", label: "Membership Payments", icon: "credit_card", exact: false },
  { href: "/admin-console/analytics", label: "Analytics", icon: "analytics", exact: false },
  { href: "/admin-console/communications", label: "Communications", icon: "campaign", exact: false },
  { href: "/admin-console/ai", label: "AI Summaries", icon: "auto_awesome", exact: false },
  { href: "/admin-console/tasks", label: "Task Delegation", icon: "task_alt", exact: false },
  { href: "/admin-console/permissions", label: "Permissions & RBAC", icon: "admin_panel_settings", exact: false },
  { href: "/admin-console/settings", label: "System Settings", icon: "settings", exact: false },
] as const;

/** One console nav entry. The shell renders whichever ones the session's scopes permit (spec §6.5). */
export type ConsoleNavItem = (typeof ADMIN_CONSOLE_NAV)[number];
