import { describe, expect, it } from "vitest";

import { hasScope, isOwner, isStaff } from "@/src/modules/identity/domain/staff-authorization";
import { STAFF_SCOPES, isStaffScope } from "@/src/modules/identity/domain/staff-scopes";

const member = { aud: "member", roles: ["learner"] } as const;
const reader = { aud: "staff", staffTier: "admin", scopes: ["content-review"] } as const;
const owner = { aud: "staff", staffTier: "owner", scopes: [] } as const;

describe("the staff scope catalogue", () => {
  it("names exactly the thirteen curated scopes of the design", () => {
    expect(STAFF_SCOPES).toEqual([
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
    ]);
  });

  it("refuses a scope outside the catalogue", () => {
    expect(isStaffScope("content-review")).toBe(true);
    expect(isStaffScope("staff-admin")).toBe(false);
    expect(isStaffScope("")).toBe(false);
  });
});

describe("the principal predicates", () => {
  it("counts only the staff audience as staff", () => {
    expect(isStaff(member)).toBe(false);
    expect(isStaff(reader)).toBe(true);
    expect(isStaff(owner)).toBe(true);
  });

  it("reserves owner for the owner tier", () => {
    expect(isOwner(reader)).toBe(false);
    expect(isOwner(owner)).toBe(true);
    expect(isOwner(member)).toBe(false);
  });

  it("grants a scope only to the principal that holds it", () => {
    expect(hasScope(reader, "content-review")).toBe(true);
    expect(hasScope(reader, "finance")).toBe(false);
    expect(hasScope(member, "content-review")).toBe(false);
  });

  it("gives the owner every scope implicitly, with no grant rows", () => {
    expect(hasScope(owner, "finance")).toBe(true);
    expect(hasScope(owner, "settings-admin")).toBe(true);
  });
});
