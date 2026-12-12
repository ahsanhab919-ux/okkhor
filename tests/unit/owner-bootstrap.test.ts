// @vitest-environment node
import { compare } from "bcryptjs";
import { beforeEach, describe, expect, it } from "vitest";

import {
  applyOwnerBootstrap,
  resolveOwnerBootstrapPlan,
  type OwnerBootstrapDeps,
  type OwnerBootstrapInput,
} from "@/src/modules/identity/application/owner-bootstrap";
import type { UserRecord } from "@/src/modules/identity/domain/auth-types";
import {
  getAuthStore,
  getMemoryAuthRepository,
  resetAuthStoreForTesting,
} from "@/src/modules/identity/infrastructure/auth-store";
import { createMemoryStaffScopeRepository } from "@/src/modules/identity/infrastructure/staff-scope-repository";

/** The mixed-case address proves the planner normalizes before it decides. */
const INPUT: OwnerBootstrapInput = {
  email: "Owner@Example.com",
  password: "correct-horse-1",
  displayName: "Okkhor Owner",
};

/** A deterministic stand-in for bcrypt, so the convergence suites never pay the salt cost. */
const fastHash = async (password: string) => `hashed:${password}`;

function deps(overrides: Partial<OwnerBootstrapDeps> = {}): OwnerBootstrapDeps {
  return {
    users: getMemoryAuthRepository(),
    scopes: createMemoryStaffScopeRepository(),
    now: () => "2026-12-12T00:00:00.000Z",
    hashPassword: fastHash,
    ...overrides,
  };
}

/** A promotion replaces the stored row, so always resolve the account through the email index. */
function accountFor(email: string): UserRecord | undefined {
  const id = getAuthStore().usersByEmail.get(email.toLowerCase());

  return id ? getAuthStore().usersById.get(id) : undefined;
}

/** Seeds a member account at the configured address — the pre-migration shape the script converges. */
async function seedMember(email: string): Promise<UserRecord> {
  const record: UserRecord = {
    id: "u-existing",
    email,
    displayName: "Existing Member",
    locale: "bn-BD",
    roles: ["learner"],
    accountKind: "member",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    passwordUpdatedAt: "2026-01-01T00:00:00.000Z",
    passwordHash: "existing-hash",
    emailVerifiedAt: "2026-01-01T00:00:00.000Z",
  };

  await getMemoryAuthRepository().createUser(record);

  return record;
}

beforeEach(() => {
  resetAuthStoreForTesting();
});

describe("the owner bootstrap planner", () => {
  it("rejects a missing or malformed email before it looks at the account", () => {
    expect(() => resolveOwnerBootstrapPlan({ ...INPUT, email: "   " }, undefined)).toThrow(
      /BOOTSTRAP_ADMIN_EMAIL/,
    );
    expect(() => resolveOwnerBootstrapPlan({ ...INPUT, email: "not-an-email" }, undefined)).toThrow(
      /BOOTSTRAP_ADMIN_EMAIL/,
    );
  });

  it("plans a create with the address normalized and the display name defaulted", () => {
    expect(resolveOwnerBootstrapPlan({ ...INPUT, displayName: "   " }, undefined)).toEqual({
      action: "create",
      email: "owner@example.com",
      displayName: "Okkhor Owner",
    });
  });

  it("enforces the password policy before it plans a create", () => {
    expect(() => resolveOwnerBootstrapPlan({ ...INPUT, password: "short1" }, undefined)).toThrow(
      /BOOTSTRAP_ADMIN_PASSWORD/,
    );
    expect(resolveOwnerBootstrapPlan(INPUT, undefined)).toMatchObject({ action: "create" });
  });

  it("normalizes a supplied phone number and refuses an invalid one", () => {
    expect(
      resolveOwnerBootstrapPlan({ ...INPUT, phoneNumber: "01712345678" }, undefined),
    ).toMatchObject({ action: "create", phoneNumber: "+8801712345678" });
    expect(() => resolveOwnerBootstrapPlan({ ...INPUT, phoneNumber: "12345" }, undefined)).toThrow(
      /BOOTSTRAP_ADMIN_PHONE/,
    );
  });

  it("plans a promote for an existing member and a noop for an existing owner", async () => {
    const member = await seedMember("owner@example.com");

    expect(resolveOwnerBootstrapPlan(INPUT, member)).toEqual({ action: "promote", user: member });

    const owner: UserRecord = { ...member, accountKind: "staff", staffTier: "owner", roles: [] };

    expect(resolveOwnerBootstrapPlan(INPUT, owner)).toEqual({ action: "noop", user: owner });
  });

  it("does not demand the environment password when the account already exists", async () => {
    const member = await seedMember("owner@example.com");

    expect(() => resolveOwnerBootstrapPlan({ ...INPUT, password: "" }, member)).not.toThrow();
  });
});

describe("the owner bootstrap applier", () => {
  it("creates the owner — staff, tier owner, no member role — on a fresh deployment", async () => {
    const outcome = await applyOwnerBootstrap(INPUT, deps());

    expect(outcome.action).toBe("created");

    const account = accountFor("owner@example.com");

    expect(account?.id).toBe(outcome.userId);
    expect(account).toMatchObject({
      accountKind: "staff",
      staffTier: "owner",
      roles: [],
      passwordHash: "hashed:correct-horse-1",
      emailVerifiedAt: "2026-12-12T00:00:00.000Z",
    });
  });

  it("hashes with bcrypt by default, so a real owner sign-in can verify the password", async () => {
    await applyOwnerBootstrap(INPUT, deps({ hashPassword: undefined }));

    const account = accountFor("owner@example.com");

    expect(await compare("correct-horse-1", account?.passwordHash ?? "")).toBe(true);
  });

  it("converges an existing account in place — same id, same credential, roles cleared", async () => {
    const seeded = await seedMember("owner@example.com");

    const outcome = await applyOwnerBootstrap(INPUT, deps());

    expect(outcome).toEqual({ action: "promoted", userId: seeded.id });

    expect(accountFor("owner@example.com")).toMatchObject({
      id: seeded.id,
      accountKind: "staff",
      staffTier: "owner",
      roles: [],
      passwordHash: "existing-hash",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-12-12T00:00:00.000Z",
    });
  });

  it("clears a scope grant the account carried as an admin, because the owner holds no rows", async () => {
    const seeded = await seedMember("owner@example.com");
    const scopes = createMemoryStaffScopeRepository();
    await scopes.grantScope({ userId: seeded.id, scope: "finance", grantedBy: seeded.id });

    await applyOwnerBootstrap(INPUT, deps({ scopes }));

    expect(await scopes.listScopesByUserId(seeded.id)).toEqual([]);
  });

  it("is idempotent — a second run neither duplicates the account nor rewrites it", async () => {
    const first = await applyOwnerBootstrap(INPUT, deps());
    const second = await applyOwnerBootstrap(INPUT, deps());

    expect(first.action).toBe("created");
    expect(second).toEqual({ action: "unchanged", userId: first.userId });
    expect(Array.from(getAuthStore().usersById.values())).toHaveLength(1);
  });
});
