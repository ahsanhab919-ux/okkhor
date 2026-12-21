import type { AccountKind, StaffTier } from "@/src/modules/identity/domain/auth-types";
import { isOwner, isStaff, hasScope } from "@/src/modules/identity/domain/staff-authorization";
import type { StaffScope } from "@/src/modules/identity/domain/staff-scopes";

/**
 * The marker for a nav area no scope may open. Staff management is owner-only by design — spec §6.1,
 * "Deliberately not assignable: staff management itself" — so those entries are named here rather
 * than left unmapped, which keeps the map total and the omission deliberate.
 */
export const OWNER_ONLY_NAV = "owner-only" as const;

export type ConsoleNavAccess = StaffScope | typeof OWNER_ONLY_NAV;

/** The audience shape the two predicates and the filter accept — the claims a session carries. */
export type NavPrincipal = {
  aud: AccountKind;
  staffTier?: StaffTier;
  scopes?: readonly string[];
};

/**
 * The console path → scope map (spec §6.1's "Console areas" column). Mirrors `ADMIN_CONSOLE_NAV` in
 * `admin-console-shell.tsx`; `tests/unit/console-nav-scopes.test.ts` asserts the two stay in step.
 */
export const CONSOLE_NAV_SCOPES: Record<string, ConsoleNavAccess> = {
  "/admin-console": "analytics-viewer",
  "/admin-console/users": "membership-admin",
  "/admin-console/scholars": "scholar-review",
  "/admin-console/content": "content-review",
  "/admin-console/community": "community-manager",
  "/admin-console/episodes": "content-review",
  "/admin-console/video": "media-manager",
  "/admin-console/curriculum": "curriculum-editor",
  "/admin-console/upload": "media-manager",
  "/admin-console/payments": "finance",
  "/admin-console/membership-payments": "membership-admin",
  "/admin-console/analytics": "analytics-viewer",
  "/admin-console/communications": "communications",
  "/admin-console/ai": "content-review",
  "/admin-console/tasks": "task-manager",
  "/admin-console/permissions": OWNER_ONLY_NAV,
  "/admin-console/settings": "settings-admin",
};

/** The access an area needs, or `undefined` if the nav gained an entry this map has not been told about. */
export function navAccessFor(href: string): ConsoleNavAccess | undefined {
  return CONSOLE_NAV_SCOPES[href];
}

/**
 * The nav a session may see (spec §6.5, route layer). The scope decision is the token's — the same
 * claim the service predicates read — so a revoked scope disappears at the next sign-in, which is
 * what §6.3 promises. A member sees nothing, an owner sees everything, and an admin sees exactly the
 * areas its grants cover. An entry the map does not know is hidden rather than shown.
 */
export function visibleConsoleNav<T extends { href: string }>(
  claims: NavPrincipal,
  nav: readonly T[],
): T[] {
  if (!isStaff(claims)) {
    return [];
  }

  if (isOwner(claims)) {
    return [...nav];
  }

  return nav.filter((item) => {
    const access = navAccessFor(item.href);

    return access !== undefined && access !== OWNER_ONLY_NAV && hasScope(claims, access);
  });
}
