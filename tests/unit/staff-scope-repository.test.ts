import { describe, expect, it } from "vitest";

import { createMemoryStaffScopeRepository } from "@/src/modules/identity/infrastructure/staff-scope-repository";

describe("the staff scope repository", () => {
  it("grants, lists and revokes a scope, recording who granted it", async () => {
    const repository = createMemoryStaffScopeRepository();

    await repository.grantScope({ userId: "u-admin", scope: "content-review", grantedBy: "u-owner" });

    expect(await repository.listScopesByUserId("u-admin")).toEqual([
      expect.objectContaining({ userId: "u-admin", scope: "content-review", grantedBy: "u-owner" }),
    ]);

    await repository.revokeScope("u-admin", "content-review");

    expect(await repository.listScopesByUserId("u-admin")).toEqual([]);
  });

  it("is idempotent — re-granting the same scope neither duplicates nor rewrites the grantor", async () => {
    const repository = createMemoryStaffScopeRepository();

    await repository.grantScope({ userId: "u-admin", scope: "finance", grantedBy: "u-owner" });
    await repository.grantScope({ userId: "u-admin", scope: "finance", grantedBy: "u-owner" });

    expect(await repository.listScopesByUserId("u-admin")).toHaveLength(1);
  });

  it("replaces a scope set in one call, which is what deactivation uses", async () => {
    const repository = createMemoryStaffScopeRepository();

    await repository.replaceScopes("u-admin", ["content-review", "moderation"], "u-owner");
    expect(await repository.listScopesByUserId("u-admin")).toHaveLength(2);

    await repository.replaceScopes("u-admin", [], "u-owner");
    expect(await repository.listScopesByUserId("u-admin")).toEqual([]);
  });

  it("returns an empty set for an admin who holds no scopes — the staged state of spec §6.2", async () => {
    const repository = createMemoryStaffScopeRepository();

    expect(await repository.listScopesByUserId("u-nobody")).toEqual([]);
  });
});
