import { describe, expect, it } from "vitest";

import { signAccessToken, verifyAccessToken, verifyAccessTokenEdge } from "@/src/modules/identity/domain/auth-jwt";
import type { UserProfile } from "@/src/modules/identity/domain/auth-types";

function profile(overrides: Partial<UserProfile>): UserProfile {
  const now = new Date().toISOString();
  return {
    id: "u-1",
    email: "a@example.com",
    displayName: "A",
    locale: "en",
    roles: ["learner"],
    accountKind: "member",
    createdAt: now,
    updatedAt: now,
    passwordUpdatedAt: now,
    ...overrides,
  };
}

describe("the access-token audience", () => {
  it("mints a member token for a member account", async () => {
    const token = await signAccessToken(profile({ accountKind: "member" }), "s-1", "member");
    const claims = await verifyAccessToken(token);

    expect(claims.aud).toBe("member");
  });

  it("mints a staff token carrying the tier and the scopes", async () => {
    const token = await signAccessToken(
      profile({ accountKind: "staff", staffTier: "admin", roles: [] }),
      "s-2",
      "staff",
      ["content-review"],
    );
    const claims = await verifyAccessToken(token);

    expect(claims).toMatchObject({ aud: "staff", staffTier: "admin", scopes: ["content-review"] });
  });

  it("reads an absent audience as a member session, on the origin and on the edge", async () => {
    const legacy = await signAccessToken(profile({}), "s-3", "member");

    for (const verify of [verifyAccessToken, verifyAccessTokenEdge]) {
      const claims = await verify(legacy);
      expect(claims.aud).toBe("member");
    }
  });
});
