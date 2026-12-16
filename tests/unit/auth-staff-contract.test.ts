import { describe, expect, it } from "vitest";

import { accessClaimsSchema, staffAccountSchema } from "@/src/modules/identity/domain/auth-schemas";

describe("the staff identity contract", () => {
  it("accepts a member account with member roles only", () => {
    const parsed = staffAccountSchema.parse({
      accountKind: "member",
      staffTier: null,
      roles: ["learner", "scholar"],
    });

    expect(parsed.accountKind).toBe("member");
    expect(parsed.staffTier).toBeNull();
  });

  it("refuses a staff account that carries no staff tier", () => {
    expect(() =>
      staffAccountSchema.parse({ accountKind: "staff", staffTier: null, roles: [] }),
    ).toThrow();
  });

  it("refuses a member account that carries a staff tier", () => {
    expect(() =>
      staffAccountSchema.parse({ accountKind: "member", staffTier: "admin", roles: [] }),
    ).toThrow();
  });

  it("reads an absent audience as a member session", () => {
    const claims = accessClaimsSchema.parse({
      sub: "u-1",
      sessionId: "s-1",
      type: "access",
      emailVerified: true,
      roles: ["learner"],
    });

    expect(claims.aud).toBe("member");
  });

  it("carries the tier and the scopes on a staff claim", () => {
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
