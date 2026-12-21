import { describe, expect, it } from "vitest";

import { ADMIN_CONSOLE_NAV } from "@/src/modules/experience/ui/admin-console/console-nav";
import {
  CONSOLE_NAV_SCOPES,
  OWNER_ONLY_NAV,
  visibleConsoleNav,
} from "@/src/modules/experience/ui/admin-console/console-nav-scopes";
import { STAFF_SCOPES, isStaffScope } from "@/src/modules/identity/domain/staff-scopes";

type Principal = { aud: "member" | "staff"; staffTier?: "owner" | "admin"; scopes?: string[] };

const owner: Principal = { aud: "staff", staffTier: "owner", scopes: [] };
const admin = (scopes: string[]): Principal => ({ aud: "staff", staffTier: "admin", scopes });
const member: Principal = { aud: "member" };

/** The hrefs one principal would see, in nav order. */
function visibleHrefs(claims: Principal): string[] {
  return visibleConsoleNav(claims, ADMIN_CONSOLE_NAV).map((item) => item.href);
}

const ALL_HREFS = ADMIN_CONSOLE_NAV.map((item) => item.href);

describe("the console nav → scope map (spec §6.1, §6.5)", () => {
  it("maps every console nav entry, and nothing that is not one", () => {
    expect(Object.keys(CONSOLE_NAV_SCOPES).sort()).toEqual([...ALL_HREFS].sort());
  });

  it("maps every entry to a real scope or the owner-only marker", () => {
    for (const access of Object.values(CONSOLE_NAV_SCOPES)) {
      expect(access === OWNER_ONLY_NAV || isStaffScope(access)).toBe(true);
    }
  });

  it("keeps permissions policy owner-only and opens member support roster to membership-admin", () => {
    expect(CONSOLE_NAV_SCOPES["/admin-console/users"]).toBe("membership-admin");
    expect(CONSOLE_NAV_SCOPES["/admin-console/permissions"]).toBe(OWNER_ONLY_NAV);
  });

  it("uses every scope in the catalogue except the two with their own surface", () => {
    // `moderation` rides on the content area and `audit-viewer` has no console nav entry, so both
    // are legitimately absent from this map; the rest must appear at least once.
    const mapped = Object.values(CONSOLE_NAV_SCOPES).filter(isStaffScope);
    for (const scope of STAFF_SCOPES) {
      if (scope === "moderation" || scope === "audit-viewer") {
        continue;
      }
      expect(mapped).toContain(scope);
    }
  });

  it("gives the owner every entry, the owner-only ones included", () => {
    expect(visibleHrefs(owner)).toEqual(ALL_HREFS);
  });

  it("shows an admin only the areas its scopes cover", () => {
    expect(visibleHrefs(admin(["content-review"]))).toEqual([
      "/admin-console/content",
      "/admin-console/episodes",
      "/admin-console/ai",
    ]);
  });

  it("never shows an admin an owner-only entry, even holding every scope", () => {
    const seen = visibleHrefs(admin([...STAFF_SCOPES]));
    expect(seen).toContain("/admin-console/users");
    expect(seen).not.toContain("/admin-console/permissions");
  });

  it("shows an admin holding every scope each area exactly once", () => {
    const seen = visibleHrefs(admin([...STAFF_SCOPES]));
    expect(new Set(seen).size).toBe(seen.length);
    expect(seen.length).toBe(ALL_HREFS.length - 1);
  });

  it("gives an admin with no scopes an empty console — a valid staged state (spec §6.2)", () => {
    expect(visibleHrefs(admin([]))).toEqual([]);
  });

  it("gives a member no console nav at all", () => {
    expect(visibleHrefs(member)).toEqual([]);
  });

  it("gives an unverified-looking member no console nav either", () => {
    expect(visibleHrefs({ aud: "member", scopes: [...STAFF_SCOPES] })).toEqual([]);
  });
});
