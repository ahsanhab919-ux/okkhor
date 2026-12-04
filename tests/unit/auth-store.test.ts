import { beforeEach, describe, expect, it } from "vitest";

import type { UserRecord, VerificationCodeRecord } from "@/src/modules/identity/domain/auth-types";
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
