import { beforeEach, describe, expect, it } from "vitest";

import type { AuthRepository, UserRecord } from "@/src/modules/identity/domain/auth-types";
import {
  getMemoryAuthRepository,
  resetAuthStoreForTesting,
} from "@/src/modules/identity/infrastructure/auth-store";

beforeEach(() => {
  resetAuthStoreForTesting();
});

async function seedUser(
  repository: AuthRepository,
  accountKind: "member" | "staff",
): Promise<UserRecord> {
  const now = new Date().toISOString();
  const record: UserRecord = {
    id: `u-${accountKind}`,
    email: `${accountKind}@example.com`,
    displayName: accountKind,
    locale: "en",
    roles: accountKind === "member" ? ["learner"] : [],
    accountKind,
    staffTier: accountKind === "staff" ? "admin" : undefined,
    createdAt: now,
    updatedAt: now,
    passwordUpdatedAt: now,
    passwordHash: "x",
    emailVerifiedAt: now,
  };

  await repository.createUser(record);

  return record;
}

describe("the session audience", () => {
  it("stamps a member audience on a member's session", async () => {
    const repository = getMemoryAuthRepository();
    const user = await seedUser(repository, "member");

    await repository.createSession({
      id: "s-1",
      userId: user.id,
      familyId: "f-1",
      refreshTokenHash: "h",
      audience: "member",
      createdAt: new Date().toISOString(),
      lastSeenAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
    });

    expect((await repository.getSessionById("s-1"))?.audience).toBe("member");
  });

  it("stamps a staff audience on an admin's session", async () => {
    const repository = getMemoryAuthRepository();
    const user = await seedUser(repository, "staff");

    await repository.createSession({
      id: "s-2",
      userId: user.id,
      familyId: "f-2",
      refreshTokenHash: "h",
      audience: "staff",
      createdAt: new Date().toISOString(),
      lastSeenAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
    });

    expect((await repository.getSessionById("s-2"))?.audience).toBe("staff");
    expect((await repository.getUserById(user.id))?.accountKind).toBe("staff");
  });
});
