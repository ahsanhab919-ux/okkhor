import { beforeEach, describe, expect, it } from "vitest";

import {
  changePassword,
  listActiveSessions,
  loginUser,
  provisionUser,
  revokeSession,
} from "@/src/modules/identity/application/auth-service";
import { passwordChangeSchema } from "@/src/modules/identity/domain/auth-schemas";
import type { AuthSessionRecord } from "@/src/modules/identity/domain/auth-types";
import { getAuthRepository } from "@/src/modules/identity/infrastructure/auth-repository";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";

const PASSWORD = "Okkhor2026";

function makeSession(
  overrides: Partial<AuthSessionRecord> & { id: string; userId: string },
): AuthSessionRecord {
  return {
    familyId: overrides.id,
    audience: "member",
    refreshTokenHash: "test-hash",
    createdAt: "2026-01-01T00:00:00.000Z",
    lastSeenAt: "2026-01-01T00:00:00.000Z",
    expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
    ...overrides,
  };
}

async function registeredMember(email = "member@example.com") {
  const result = await provisionUser({
    email,
    displayName: "Security Member",
    password: PASSWORD,
    locale: "bn-BD",
    roles: ["learner"],
  });

  const [session] = await getAuthRepository().listSessionsByUserId(result.user.id);

  return { id: result.user.id, sessionId: session!.id };
}

describe("security domain rules", () => {
  it("accepts a current password and a policy-compliant new password", () => {
    expect(passwordChangeSchema.parse({ currentPassword: "anything", newPassword: "BrandNew2026" })).toEqual({
      currentPassword: "anything",
      newPassword: "BrandNew2026",
    });
  });

  it("requires a current password", () => {
    expect(() => passwordChangeSchema.parse({ currentPassword: "", newPassword: "BrandNew2026" })).toThrow();
  });

  it("enforces the registration password policy on the new password", () => {
    expect(() => passwordChangeSchema.parse({ currentPassword: "x", newPassword: "short" })).toThrow();
    expect(() => passwordChangeSchema.parse({ currentPassword: "x", newPassword: "allletters" })).toThrow();
    expect(() => passwordChangeSchema.parse({ currentPassword: "x", newPassword: "12345678" })).toThrow();
  });
});

describe("listActiveSessions", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
  });

  it("returns only the owner's active sessions, newest first, flagging the current one", async () => {
    const repository = getAuthRepository();

    await repository.createSession(
      makeSession({ id: "s-old", userId: "u-1", createdAt: "2026-01-01T00:00:00.000Z" }),
    );
    await repository.createSession(
      makeSession({ id: "s-current", userId: "u-1", createdAt: "2026-03-01T00:00:00.000Z" }),
    );
    await repository.createSession(
      makeSession({
        id: "s-revoked",
        userId: "u-1",
        createdAt: "2026-02-01T00:00:00.000Z",
        revokedAt: "2026-02-02T00:00:00.000Z",
      }),
    );
    await repository.createSession(
      makeSession({
        id: "s-expired",
        userId: "u-1",
        createdAt: "2026-02-01T00:00:00.000Z",
        expiresAt: "2026-02-02T00:00:00.000Z",
      }),
    );
    await repository.createSession(
      makeSession({ id: "s-foreign", userId: "u-2", createdAt: "2026-03-05T00:00:00.000Z" }),
    );

    const sessions = await listActiveSessions({ id: "u-1" }, "s-current");

    expect(sessions.map((session) => session.id)).toEqual(["s-current", "s-old"]);
    expect(sessions[0]).toEqual({
      id: "s-current",
      createdAt: "2026-03-01T00:00:00.000Z",
      expiresAt: expect.any(String),
      lastSeenAt: expect.any(String),
      isCurrent: true,
    });
    expect(sessions[1]?.isCurrent).toBe(false);
  });

  it("never exposes the refresh-token hash or the user id", async () => {
    await getAuthRepository().createSession(
      makeSession({ id: "s-1", userId: "u-1", refreshTokenHash: "secret-hash" }),
    );

    const [session] = await listActiveSessions({ id: "u-1" }, "s-1");

    expect(session).not.toHaveProperty("refreshTokenHash");
    expect(session).not.toHaveProperty("userId");
  });
});

describe("revokeSession", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
  });

  it("revokes an owned session and stamps revokedAt", async () => {
    const repository = getAuthRepository();
    await repository.createSession(makeSession({ id: "s-1", userId: "u-1" }));

    const result = await revokeSession({ id: "u-1" }, "s-1");

    expect(result.id).toBe("s-1");
    // Revocation is by family (the store stamps its own `now`), so assert the row is revoked rather
    // than comparing timestamps that are minted independently.
    expect((await repository.getSessionById("s-1"))?.revokedAt).toBeTruthy();
  });

  it("revokes the whole rotation family, not just the named row", async () => {
    const repository = getAuthRepository();
    // Two rows share one family: a rotated ancestor and the current session. Revoking one must end
    // both, otherwise the "signed-out" session can be resurrected through its sibling.
    await repository.createSession(makeSession({ id: "s-1", userId: "u-1", familyId: "fam-1" }));
    await repository.createSession(makeSession({ id: "s-2", userId: "u-1", familyId: "fam-1" }));

    await revokeSession({ id: "u-1" }, "s-1");

    expect((await repository.getSessionById("s-1"))?.revokedAt).toBeTruthy();
    expect((await repository.getSessionById("s-2"))?.revokedAt).toBeTruthy();
  });

  it("404s a session owned by another member without touching it", async () => {
    const repository = getAuthRepository();
    await repository.createSession(makeSession({ id: "s-other", userId: "u-2" }));

    await expect(revokeSession({ id: "u-1" }, "s-other")).rejects.toMatchObject({
      code: "AUTH_SESSION_NOT_FOUND",
      status: 404,
    });
    expect((await repository.getSessionById("s-other"))?.revokedAt).toBeUndefined();
  });

  it("404s an unknown session", async () => {
    await expect(revokeSession({ id: "u-1" }, "missing")).rejects.toMatchObject({
      code: "AUTH_SESSION_NOT_FOUND",
      status: 404,
    });
  });
});

describe("changePassword", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
  });

  it("changes the password and keeps only the caller's current session active", async () => {
    const member = await registeredMember();
    const repository = getAuthRepository();
    await repository.createSession(makeSession({ id: "s-extra", userId: member.id }));

    const result = await changePassword({ id: member.id }, member.sessionId, {
      currentPassword: PASSWORD,
      newPassword: "BrandNew2026",
    });

    expect(result).toEqual({ changed: true });
    expect((await repository.getSessionById(member.sessionId))?.revokedAt).toBeUndefined();
    expect((await repository.getSessionById("s-extra"))?.revokedAt).toBeDefined();

    await expect(
      loginUser({ email: "member@example.com", password: "BrandNew2026" }),
    ).resolves.toBeDefined();
    await expect(loginUser({ email: "member@example.com", password: PASSWORD })).rejects.toMatchObject({
      code: "AUTH_INVALID_CREDENTIALS",
    });
  });

  it("refuses a wrong current password and writes nothing", async () => {
    const member = await registeredMember();
    const repository = getAuthRepository();
    await repository.createSession(makeSession({ id: "s-extra", userId: member.id }));

    await expect(
      changePassword({ id: member.id }, member.sessionId, {
        currentPassword: "WrongPass1",
        newPassword: "BrandNew2026",
      }),
    ).rejects.toMatchObject({ code: "AUTH_PASSWORD_MISMATCH", status: 400 });

    expect((await repository.getSessionById("s-extra"))?.revokedAt).toBeUndefined();
    await expect(loginUser({ email: "member@example.com", password: PASSWORD })).resolves.toBeDefined();
  });

  it("rejects a new password that breaks the policy", async () => {
    const member = await registeredMember();

    await expect(
      changePassword({ id: member.id }, member.sessionId, {
        currentPassword: PASSWORD,
        newPassword: "weak",
      }),
    ).rejects.toMatchObject({ code: "AUTH_VALIDATION_FAILED", status: 400 });
  });
});
