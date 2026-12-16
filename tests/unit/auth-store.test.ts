import { beforeEach, describe, expect, it } from "vitest";

import type {
  AuthDeviceRecord,
  AuthSessionRecord,
  UserRecord,
  VerificationCodeRecord,
} from "@/src/modules/identity/domain/auth-types";
import {
  getMemoryAuthRepository,
  resetAuthStoreForTesting,
} from "@/src/modules/identity/infrastructure/auth-store";

function member(overrides: Partial<UserRecord> = {}): UserRecord {
  return {
    id: "u-1",
    email: "member@example.com",
    displayName: "Test Member",
    locale: "bn-BD",
    roles: ["learner"],
    accountKind: "member",
    createdAt: "2026-12-04T00:00:00.000Z",
    updatedAt: "2026-12-04T00:00:00.000Z",
    passwordUpdatedAt: "2026-12-04T00:00:00.000Z",
    passwordHash: "hash",
    ...overrides,
  };
}

function code(overrides: Partial<VerificationCodeRecord> = {}): VerificationCodeRecord {
  return {
    id: "c-1",
    userId: "u-1",
    purpose: "email_verify",
    destination: "member@example.com",
    codeHash: "hash-1",
    createdAt: "2026-12-04T00:00:00.000Z",
    expiresAt: "2026-12-04T00:15:00.000Z",
    ...overrides,
  };
}

function newDevice(id: string, overrides: Partial<AuthDeviceRecord> = {}): AuthDeviceRecord {
  return {
    id,
    userId: "u-1",
    deviceHash: id,
    createdAt: "2026-01-01T00:00:00.000Z",
    lastSeenAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

describe("memory auth repository", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
  });

  it("looks a member up by email and by phone", async () => {
    const repository = getMemoryAuthRepository();
    await repository.createUser(member({ phoneNumber: "+8801712345678" }));

    expect((await repository.getUserByEmail("member@example.com"))?.id).toBe("u-1");
    expect((await repository.getUserByPhone("+8801712345678"))?.id).toBe("u-1");
  });

  it("looks a member up by email when they have no phone number", async () => {
    const repository = getMemoryAuthRepository();
    await repository.createUser(member());

    expect((await repository.getUserByEmail("member@example.com"))?.id).toBe("u-1");
  });

  it("re-indexes the email when a member changes it", async () => {
    const repository = getMemoryAuthRepository();
    await repository.createUser(member());
    await repository.updateUser(member({ email: "new@example.com" }));

    expect(await repository.getUserByEmail("member@example.com")).toBeUndefined();
    expect((await repository.getUserByEmail("new@example.com"))?.id).toBe("u-1");
  });

  it("returns the newest verification code for a purpose", async () => {
    const repository = getMemoryAuthRepository();
    await repository.createVerificationCode(code({ id: "c-old", createdAt: "2026-12-04T00:00:00.000Z" }));
    await repository.createVerificationCode(
      code({ id: "c-new", createdAt: "2026-12-04T00:10:00.000Z", codeHash: "hash-2" }),
    );

    expect((await repository.getLatestVerificationCode("u-1", "email_verify"))?.id).toBe("c-new");
  });

  it("finds a verification code by hash and purpose", async () => {
    const repository = getMemoryAuthRepository();
    await repository.createVerificationCode(code({ codeHash: "hash-x" }));

    expect((await repository.getVerificationCodeByHash("hash-x", "email_verify"))?.id).toBe("c-1");
    expect(await repository.getVerificationCodeByHash("hash-x", "password_reset")).toBeUndefined();
  });

  it("marks a verification code used", async () => {
    const repository = getMemoryAuthRepository();
    await repository.createVerificationCode(code());
    await repository.updateVerificationCode(code({ usedAt: "2026-12-04T00:05:00.000Z" }));

    expect((await repository.getLatestVerificationCode("u-1", "email_verify"))?.usedAt).toBe(
      "2026-12-04T00:05:00.000Z",
    );
  });
});

function session(
  overrides: Partial<AuthSessionRecord> & { id: string; userId: string },
): AuthSessionRecord {
  return {
    familyId: overrides.id,
    audience: "member",
    refreshTokenHash: "hash",
    createdAt: "2026-01-01T00:00:00.000Z",
    lastSeenAt: "2026-01-01T00:00:00.000Z",
    expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
    ...overrides,
  };
}

describe("memory auth repository — sessions & devices", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
  });

  it("rotates a live session exactly once (compare-and-set)", async () => {
    const repository = getMemoryAuthRepository();
    await repository.createSession(session({ id: "s-1", userId: "u-1" }));

    const live = (await repository.getSessionById("s-1"))!;
    live.rotatedAt = new Date().toISOString();

    await expect(repository.rotateSession(live)).resolves.toBe(true);
    await expect(repository.rotateSession(live)).resolves.toBe(false);
  });

  it("refuses to rotate a revoked session", async () => {
    const repository = getMemoryAuthRepository();
    await repository.createSession(
      session({ id: "s-2", userId: "u-1", revokedAt: new Date().toISOString() }),
    );

    const revoked = (await repository.getSessionById("s-2"))!;
    revoked.rotatedAt = new Date().toISOString();

    await expect(repository.rotateSession(revoked)).resolves.toBe(false);
  });

  it("revokes every live row in a family and leaves dead rows untouched", async () => {
    const repository = getMemoryAuthRepository();
    await repository.createSession(session({ id: "s-3", userId: "u-1", familyId: "f-1" }));
    await repository.createSession(
      session({
        id: "s-4",
        userId: "u-1",
        familyId: "f-1",
        revokedAt: new Date().toISOString(),
      }),
    );

    await repository.revokeSessionsByFamilyId("f-1", "family_reuse");

    const live = (await repository.getSessionById("s-3"))!;
    expect(live.revokedAt).toBeTruthy();
    expect(live.revokeReason).toBe("family_reuse");
    expect((await repository.getSessionById("s-4"))!.revokeReason).toBeUndefined();
  });

  it("stores, finds, touches, and deletes devices", async () => {
    const repository = getMemoryAuthRepository();
    const device: AuthDeviceRecord = {
      id: "d-1",
      userId: "u-1",
      deviceHash: "h-1",
      createdAt: "2026-01-01T00:00:00.000Z",
      lastSeenAt: "2026-01-01T00:00:00.000Z",
    };

    await repository.createDevice(device);

    expect(await repository.getDeviceById("d-1")).toEqual(device);
    expect(await repository.getDeviceByUserAndHash("u-1", "h-1")).toEqual(device);
    expect(await repository.getDeviceByUserAndHash("u-1", "other")).toBeUndefined();

    await repository.touchDevice("d-1", "2026-02-02T00:00:00.000Z");
    expect((await repository.getDeviceById("d-1"))!.lastSeenAt).toBe("2026-02-02T00:00:00.000Z");

    await repository.deleteDevice("d-1");
    expect(await repository.getDeviceById("d-1")).toBeUndefined();
  });

  it("stores a new device only while the account is below the cap", async () => {
    const repository = getMemoryAuthRepository();

    await expect(repository.createDeviceWithinLimit(newDevice("d-1"), 2)).resolves.toBe(true);
    await expect(repository.createDeviceWithinLimit(newDevice("d-2"), 2)).resolves.toBe(true);
    await expect(repository.createDeviceWithinLimit(newDevice("d-3"), 2)).resolves.toBe(false);

    expect((await repository.listDevicesByUserId("u-1")).map((row) => row.id).sort()).toEqual(["d-1", "d-2"]);
  });

  it("admits only as many concurrent new devices as the cap allows", async () => {
    const repository = getMemoryAuthRepository();

    const results = await Promise.all(
      Array.from({ length: 10 }, (_, index) => repository.createDeviceWithinLimit(newDevice(`d-${index}`), 3)),
    );

    expect(results.filter(Boolean)).toHaveLength(3);
    expect(await repository.listDevicesByUserId("u-1")).toHaveLength(3);
  });

  it("stores without a cap when the limit is undefined", async () => {
    const repository = getMemoryAuthRepository();

    await expect(repository.createDeviceWithinLimit(newDevice("d-1"), undefined)).resolves.toBe(true);
    await expect(repository.createDeviceWithinLimit(newDevice("d-2"), undefined)).resolves.toBe(true);

    expect(await repository.listDevicesByUserId("u-1")).toHaveLength(2);
  });
});
