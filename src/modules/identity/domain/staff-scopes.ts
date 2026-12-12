/**
 * The curated admin scope catalogue (spec §6.1). Eleven operational scopes and two read-only ones,
 * mapped 1:1 to console areas. Staff management itself is deliberately absent — creating an admin or
 * changing a scope is owner-only and never delegated (spec §6.1, "Deliberately not assignable").
 *
 * This array is the code mirror of the `auth_staff_scope_grants_scope_check` constraint in
 * `20261212130000_staff_identity_and_scope_grants.sql`; the two must change together.
 */
export const STAFF_SCOPES = [
  "content-review",
  "moderation",
  "media-manager",
  "finance",
  "membership-admin",
  "scholar-review",
  "curriculum-editor",
  "community-manager",
  "analytics-viewer",
  "audit-viewer",
  "settings-admin",
  "communications",
  "task-manager",
] as const;

export type StaffScope = (typeof STAFF_SCOPES)[number];

/** A read-only scope mutates nothing; the console renders its area without write affordances. */
export const READ_ONLY_STAFF_SCOPES: readonly StaffScope[] = ["analytics-viewer", "audit-viewer"];

export function isStaffScope(value: string): value is StaffScope {
  return (STAFF_SCOPES as readonly string[]).includes(value);
}
