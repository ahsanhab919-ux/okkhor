import { vi } from "vitest";

import {
  loginUser,
  logoutUser,
  provisionUser,
  refreshUserSession,
} from "@/src/modules/identity/application/auth-service";
import { hashDeviceId } from "@/src/modules/identity/domain/auth-devices";
import { MAX_ACTIVE_SESSIONS } from "@/src/modules/identity/domain/auth-config";
import type { AuthSessionRecord, UserRole } from "@/src/modules/identity/domain/auth-types";
import { getAuthRepository } from "@/src/modules/identity/infrastructure/auth-repository";
import {
  getAuthStore,
  getMemoryAuthRepository,
  resetAuthStoreForTesting,
} from "@/src/modules/identity/infrastructure/auth-store";

const MEMBER = {
  email: "rotator@example.com",
  displayName: "Session Rotator",
  password: "Okkhor2026",
  locale: "bn-BD",
  roles: ["learner"] as UserRole[],
};

async function liveFamilies(userId: string) {
  const sessions = await getAuthRepository().listSessionsByUserId(userId);

  return sessions.filter((session) => !session.revokedAt && !session.rotatedAt);
}

describe("session families & rotation", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("mints the rotated successor in the same family and leaves one live row", async () => {
    const first = await provisionUser({ ...MEMBER });
    const [root] = Array.from(getAuthStore().sessionsById.values());

    await refreshUserSession(first.tokens.refreshToken, { deviceHash: hashDeviceId(first.deviceToken!) });

    const successor = Array.from(getAuthStore().sessionsById.values()).find(
      (row) => row.parentSessionId === root.id,
    );
    expect(successor).toBeDefined();
    expect(successor!.familyId).toBe(root.familyId);

    const live = await liveFamilies(first.user.id);
    expect(live).toHaveLength(1);
    expect(live[0].id).toBe(successor!.id);
  });

  it("revokes the whole family when a rotated token is replayed after the grace window", async () => {
    const first = await provisionUser({ ...MEMBER });
    await refreshUserSession(first.tokens.refreshToken, { deviceHash: hashDeviceId(first.deviceToken!) });

    vi.useFakeTimers();
    vi.setSystemTime(Date.now() + 60_000); // past the 15 s grace

    await expect(refreshUserSession(first.tokens.refreshToken, { deviceHash: hashDeviceId(first.deviceToken!) })).rejects.toMatchObject({
      code: "AUTH_TOKEN_INVALID",
      status: 401,
    });

    const rows = Array.from(getAuthStore().sessionsById.values());
    expect(rows.every((row) => row.revokedAt)).toBe(true);
    expect(rows.some((row) => row.revokeReason === "family_reuse")).toBe(true);
  });

  it("never grants grace to a token revoked by logout", async () => {
    const first = await provisionUser({ ...MEMBER });
    await logoutUser(first.tokens.refreshToken);

    await expect(refreshUserSession(first.tokens.refreshToken, { deviceHash: hashDeviceId(first.deviceToken!) })).rejects.toMatchObject({
      code: "AUTH_TOKEN_INVALID",
      status: 401,
    });

    expect(
      Array.from(getAuthStore().sessionsById.values()).every((row) => row.revokeReason === "logout"),
    ).toBe(true);
  });

  it("revokes the family once the grace fork budget is exceeded", async () => {
    const first = await provisionUser({ ...MEMBER });
    await refreshUserSession(first.tokens.refreshToken, { deviceHash: hashDeviceId(first.deviceToken!) }); // the root becomes rotated

    // Replay the rotated root inside the grace window: each retry mints in-lineage up to the budget.
    for (let attempt = 0; attempt < 4; attempt += 1) {
      await refreshUserSession(first.tokens.refreshToken, { deviceHash: hashDeviceId(first.deviceToken!) });
    }

    await expect(refreshUserSession(first.tokens.refreshToken, { deviceHash: hashDeviceId(first.deviceToken!) })).rejects.toMatchObject({
      code: "AUTH_TOKEN_INVALID",
      status: 401,
    });
    expect(
      Array.from(getAuthStore().sessionsById.values()).some(
        (row) => row.revokeReason === "family_reuse",
      ),
    ).toBe(true);
  });

  it("does not double-rotate a row when two refreshes race (compare-and-set)", async () => {
    const first = await provisionUser({ ...MEMBER });
    const [root] = Array.from(getAuthStore().sessionsById.values());

    await Promise.all([
      refreshUserSession(first.tokens.refreshToken, { deviceHash: hashDeviceId(first.deviceToken!) }),
      refreshUserSession(first.tokens.refreshToken, { deviceHash: hashDeviceId(first.deviceToken!) }),
    ]);

    const successors = Array.from(getAuthStore().sessionsById.values()).filter(
      (row) => row.parentSessionId === root.id,
    );
    // The CAS lets exactly one path rotate; the loser mints within the grace budget (§6.3).
    expect(successors.length).toBeGreaterThanOrEqual(1);
    expect(successors.length).toBeLessThanOrEqual(2);
    expect(
      Array.from(getAuthStore().sessionsById.values()).every(
        (row) => row.revokeReason !== "family_reuse",
      ),
    ).toBe(true);
  });

  it("evicts the least-recently-used family at the cap, never the new one", async () => {
    const member = await provisionUser({ ...MEMBER });
    const repository = getMemoryAuthRepository();

    for (let index = 0; index < MAX_ACTIVE_SESSIONS - 1; index += 1) {
      const seeded: AuthSessionRecord = {
        id: `seed-${index}`,
        userId: member.user.id,
        familyId: `family-${index}`,
        audience: "member",
        refreshTokenHash: "seed-hash",
        createdAt: "2026-01-01T00:00:00.000Z",
        lastSeenAt: `2026-01-0${index + 1}T00:00:00.000Z`,
        expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
      };
      await repository.createSession(seeded);
    }

    const grant = await loginUser(
      { email: MEMBER.email, password: MEMBER.password },
      { deviceHash: hashDeviceId(member.deviceToken!) },
    );

    expect(grant.status).toBe("authenticated");

    const evicted = Array.from(getAuthStore().sessionsById.values()).filter(
      (row) => row.revokeReason === "cap_evicted",
    );
    expect(evicted).toHaveLength(1);
    expect(evicted[0].familyId).toBe("family-0");
    expect((await liveFamilies(member.user.id)).length).toBeLessThanOrEqual(MAX_ACTIVE_SESSIONS);
  });
});
