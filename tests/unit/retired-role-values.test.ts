import { describe, expect, it } from "vitest";

import {
  accessClaimsSchema,
  provisionUserSchema,
  staffAccountSchema,
} from "@/src/modules/identity/domain/auth-schemas";

/** A valid registration body, so each case isolates the `roles` field it is testing. */
const MEMBER_BASE = {
  email: "member@example.com",
  phoneNumber: "",
  displayName: "A Member",
  password: "correct-horse-1",
  locale: "bn-BD",
};

describe("the retired role values", () => {
  it("refuses `admin` at the provisioning boundary", () => {
    expect(provisionUserSchema.safeParse({ ...MEMBER_BASE, roles: ["admin"] }).success).toBe(false);
  });

  it("refuses `super_admin` at the provisioning boundary", () => {
    expect(provisionUserSchema.safeParse({ ...MEMBER_BASE, roles: ["super_admin"] }).success).toBe(
      false,
    );
  });

  it("refuses a retired value in the account-pairing schema", () => {
    expect(
      staffAccountSchema.safeParse({
        accountKind: "member",
        staffTier: null,
        roles: ["admin"],
      }).success,
    ).toBe(false);
  });

  it("refuses a retired value on an arriving member claim", () => {
    expect(
      accessClaimsSchema.safeParse({
        sub: "u-1",
        sessionId: "s-1",
        type: "access",
        emailVerified: true,
        roles: ["admin"],
      }).success,
    ).toBe(false);
  });

  it("still accepts the two member roles", () => {
    const parsed = provisionUserSchema.parse({ ...MEMBER_BASE, roles: ["learner", "scholar"] });

    expect(parsed.roles).toEqual(["learner", "scholar"]);
  });

  it("still reads a staff claim, which carries no roles at all", () => {
    const claims = accessClaimsSchema.parse({
      sub: "u-2",
      sessionId: "s-2",
      type: "access",
      emailVerified: true,
      aud: "staff",
      staffTier: "admin",
      scopes: ["content-review"],
    });

    expect(claims).toMatchObject({ aud: "staff", staffTier: "admin", scopes: ["content-review"] });
  });
});
