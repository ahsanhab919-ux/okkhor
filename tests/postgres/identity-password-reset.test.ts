import { randomUUID } from "node:crypto";

import { afterAll, describe, expect, it } from "vitest";

import { getPostgresAuthRepository } from "@/src/modules/identity/infrastructure/postgres-auth-repository";
import {
  closeSharedPostgresPool,
  getSharedPostgresPool,
} from "@/src/modules/platform/infrastructure/postgres-config";

const HAS_POSTGRES = Boolean(process.env.DATABASE_URL);

describe.skipIf(!HAS_POSTGRES)("atomic password reset", () => {
  const createdUserIds: string[] = [];

  afterAll(async () => {
    if (!HAS_POSTGRES) {
      return;
    }

    const pool = getSharedPostgresPool();
    await pool.query("DELETE FROM auth_verification_codes WHERE user_id = ANY($1)", [createdUserIds]);
    await pool.query("DELETE FROM auth_devices WHERE user_id = ANY($1)", [createdUserIds]);
    await pool.query("DELETE FROM auth_sessions WHERE user_id = ANY($1)", [createdUserIds]);
    await pool.query("DELETE FROM auth_users WHERE id = ANY($1)", [createdUserIds]);
    await closeSharedPostgresPool();
  });

  /** Seeds a member with one active session, one remembered device, and one unused reset code. */
  async function seed() {
    const repo = getPostgresAuthRepository();
    const userId = randomUUID();
    const codeId = randomUUID();
    const now = new Date().toISOString();
    const codeHash = `reset-hash-${randomUUID()}`;

    createdUserIds.push(userId);

    await repo.createUser({
      id: userId,
      email: `reset-${randomUUID()}@example.com`,
      displayName: "Reset Member",
      locale: "bn-BD",
      roles: ["learner"],
      createdAt: now,
      updatedAt: now,
      passwordUpdatedAt: now,
      passwordHash: "old-hash",
    });
    await repo.createSession({
      id: randomUUID(),
      userId,
      familyId: randomUUID(),
      refreshTokenHash: `refresh-${randomUUID()}`,
      createdAt: now,
      lastSeenAt: now,
      expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
    });
    await repo.createDevice({
      id: randomUUID(),
      userId,
      deviceHash: `device-${randomUUID()}`,
      createdAt: now,
      lastSeenAt: now,
    });
    await repo.createVerificationCode({
      id: codeId,
      userId,
      purpose: "password_reset",
      destination: "member@example.com",
      codeHash,
      createdAt: now,
      expiresAt: new Date(Date.now() + 900_000).toISOString(),
    });

    return { userId, codeId };
  }

  it("commits the password, spent code, session revocation, and device wipe together", async () => {
    const repo = getPostgresAuthRepository();
    const { userId, codeId } = await seed();
    const at = new Date().toISOString();

    await repo.applyPasswordReset({
      userId,
      passwordHash: "new-hash",
      passwordUpdatedAt: at,
      resetCodeId: codeId,
      resetCodeUsedAt: at,
      revokeReason: "password_reset",
    });

    expect((await repo.getUserById(userId))?.passwordHash).toBe("new-hash");

    const code = await repo.getLatestVerificationCode(userId, "password_reset");
    expect(code?.usedAt).toBe(at);

    const sessions = await repo.listSessionsByUserId(userId);
    expect(sessions).toHaveLength(1);
    expect(sessions[0].revokedAt).toBe(at);
    expect(sessions[0].revokeReason).toBe("password_reset");

    expect(await repo.listDevicesByUserId(userId)).toHaveLength(0);
  });

  it("rolls the whole reset back when a later write fails, so the account is never partially reset", async () => {
    const repo = getPostgresAuthRepository();
    const { userId, codeId } = await seed();
    const at = new Date().toISOString();

    // The password write (statement 1) succeeds, then the stale-code stamp fails on an
    // unparseable timestamp; the transaction must roll the already-applied password change back.
    await expect(
      repo.applyPasswordReset({
        userId,
        passwordHash: "new-hash",
        passwordUpdatedAt: at,
        resetCodeId: codeId,
        resetCodeUsedAt: "not-a-timestamp",
        revokeReason: "password_reset",
      }),
    ).rejects.toThrow();

    // Nothing applied: the old password is intact, the code is still unused, the session is alive,
    // and the device is kept, so the member can simply retry the reset.
    expect((await repo.getUserById(userId))?.passwordHash).toBe("old-hash");
    expect((await repo.getLatestVerificationCode(userId, "password_reset"))?.usedAt).toBeUndefined();
    expect((await repo.listSessionsByUserId(userId))[0].revokedAt).toBeUndefined();
    expect(await repo.listDevicesByUserId(userId)).toHaveLength(1);
  });
});
