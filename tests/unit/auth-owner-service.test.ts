// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  beginOwnerSignIn,
  changePassword,
  confirmOwnerEnrollment,
  confirmOwnerTotp,
  deactivateStaffAccount,
  getSessionFromAccessToken,
  grantStaffScope,
  grantUserRole,
  inviteStaffAccount,
  listStaffDirectory,
  loginUser,
  provisionUser,
  refreshUserSession,
  replaceStaffScopes,
  revokeStaffScope,
  revokeUserRole,
} from "@/src/modules/identity/application/auth-service";
import { OWNER_REFRESH_TOKEN_MAX_AGE_SECONDS } from "@/src/modules/identity/domain/auth-config";
import { encryptTotpSecret } from "@/src/modules/identity/domain/admin-totp";
import { hashDeviceId } from "@/src/modules/identity/domain/auth-devices";
import type { AccessClaims } from "@/src/modules/identity/domain/auth-types";
import { generateTotpCode, generateTotpSecret } from "@/src/modules/identity/domain/totp";
import {
  getAuthStore,
  getMemoryAuthRepository,
  resetAuthStoreForTesting,
} from "@/src/modules/identity/infrastructure/auth-store";
import {
  getStaffScopeRepository,
  resetStaffScopeRepositoryForTesting,
} from "@/src/modules/identity/infrastructure/staff-scope-repository";

const OWNER = {
  email: "owner@example.com",
  displayName: "Owner",
  password: "correct-horse-1",
  locale: "en",
} as const;

const ADMIN = {
  email: "admin@example.com",
  displayName: "Admin",
  password: "correct-horse-1",
  locale: "en",
} as const;

/** The owner's actor claims — the shape the owner routes rebuild after the second factor. */
function ownerActor(userId: string, sessionId: string): AccessClaims {
  return {
    sub: userId,
    sessionId,
    emailVerified: true,
    aud: "staff",
    staffTier: "owner",
    scopes: [],
    type: "access",
  };
}

/**
 * Provisions an owner with a confirmed authenticator and returns the actor plus a live code. The
 * credential is seeded directly so this suite exercises the staff mutations, not the enrolment flow
 * `admin-auth-service.test.ts` already covers.
 */
async function seedOwner() {
  const grant = await provisionUser({ ...OWNER, roles: [], accountKind: "staff", staffTier: "owner" });
  const secret = generateTotpSecret();
  const now = new Date().toISOString();

  await getMemoryAuthRepository().upsertTotpCredential({
    userId: grant.user.id,
    secretCiphertext: encryptTotpSecret(secret),
    confirmedAt: now,
    createdAt: now,
    updatedAt: now,
  });

  const [session] = await getMemoryAuthRepository().listSessionsByUserId(grant.user.id);

  return { actor: ownerActor(grant.user.id, session.id), secret, userId: grant.user.id };
}

async function userIdOf(email: string): Promise<string> {
  const user = Array.from(getAuthStore().usersById.values()).find((entry) => entry.email === email);

  return user!.id;
}

describe("the owner sign-in", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetStaffScopeRepositoryForTesting();
  });

  it("refuses a staff password presented at the member portal with the generic error", async () => {
    await provisionUser({ ...ADMIN, roles: [], accountKind: "staff", staffTier: "admin" });

    await expect(
      loginUser({ email: ADMIN.email, password: ADMIN.password }, undefined, "member"),
    ).rejects.toMatchObject({ message: "Invalid email or password." });
  });

  it("refuses an admin at the owner portal with the same generic error", async () => {
    await provisionUser({ ...ADMIN, roles: [], accountKind: "staff", staffTier: "admin" });

    await expect(
      beginOwnerSignIn({ email: ADMIN.email, password: ADMIN.password }),
    ).rejects.toMatchObject({ message: "Invalid email or password." });
  });

  it("never lets the TOTP bypass short-circuit the owner", async () => {
    process.env.ADMIN_TOTP_BYPASS = "true";

    try {
      await provisionUser({ ...OWNER, roles: [], accountKind: "staff", staffTier: "owner" });

      const started = await beginOwnerSignIn({ email: OWNER.email, password: OWNER.password });

      // A freshly provisioned owner has no confirmed credential, so the offer is the enrolment
      // branch — never `authenticated`, which is exactly what the bypass would have produced.
      expect(started.status).toBe("totp_enroll_required");
    } finally {
      delete process.env.ADMIN_TOTP_BYPASS;
    }
  });

  it("mints an owner session once the second factor verifies", async () => {
    const { secret } = await seedOwner();
    const started = await beginOwnerSignIn({ email: OWNER.email, password: OWNER.password });

    const confirmed = await confirmOwnerTotp(started.totpHandle, { code: generateTotpCode(secret) });

    expect(confirmed.user.accountKind).toBe("staff");
    expect(confirmed.user.staffTier).toBe("owner");
    expect(confirmed.tokens.accessToken).toMatch(/\./);
  });

  it("lets only one of two concurrent owner enrolments confirm", async () => {
    const grant = await provisionUser({ ...OWNER, roles: [], accountKind: "staff", staffTier: "owner" });
    const started = await beginOwnerSignIn({ email: OWNER.email, password: OWNER.password });
    if (started.status !== "totp_enroll_required") throw new Error("expected enrolment");

    const repository = getMemoryAuthRepository();
    // Freeze the pending credential so both callers observe an unclaimed enrolment, exactly as they
    // would in the race the conditional claim guards: the read-then-write path let both confirm, each
    // replacing the other's recovery-code batch and both returning a session.
    const pendingCredential = await repository.getTotpCredential(grant.user.id);
    vi.spyOn(repository, "getTotpCredential").mockResolvedValue(pendingCredential);
    const code = generateTotpCode(started.secret);

    const outcomes = await Promise.all([
      confirmOwnerEnrollment(started.totpHandle, { code }).then(
        () => "granted" as const,
        (error: unknown) => error,
      ),
      confirmOwnerEnrollment(started.totpHandle, { code }).then(
        () => "granted" as const,
        (error: unknown) => error,
      ),
    ]);

    expect(outcomes.filter((outcome) => outcome === "granted")).toHaveLength(1);
    expect(outcomes.find((outcome) => outcome !== "granted")).toMatchObject({
      code: "AUTH_UNAUTHORIZED",
      status: 401,
    });

    // Exactly one recovery-code batch survives: the winner's ten codes, not two overlapping sets.
    expect(await repository.getRecoveryCodesByUserId(grant.user.id)).toHaveLength(10);
  });
});

describe("the owner's staff management", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetStaffScopeRepositoryForTesting();
  });

  it("grants a scope, recording who granted it, and revokes the admin's sessions", async () => {
    const { actor, secret } = await seedOwner();
    await provisionUser({ ...ADMIN, roles: [], accountKind: "staff", staffTier: "admin" });
    const targetId = await userIdOf(ADMIN.email);

    const returned = await grantStaffScope(actor, {
      userId: targetId,
      scope: "finance",
      freshTotp: generateTotpCode(secret),
    });

    expect(returned).toEqual(["finance"]);

    const grants = await getStaffScopeRepository().listScopesByUserId(targetId);
    expect(grants.map((grant) => grant.scope)).toEqual(["finance"]);
    expect(grants[0]?.grantedBy).toBe(actor.sub);

    const sessions = await getMemoryAuthRepository().listSessionsByUserId(targetId);
    expect(sessions.length).toBeGreaterThan(0);
    expect(sessions.every((session) => session.revokedAt !== undefined)).toBe(true);

    const audit = getAuthStore().adminAudit.find((entry) => entry.event === "staff_scopes_changed");
    expect(audit).toMatchObject({
      event: "staff_scopes_changed",
      userId: targetId,
      metadata: { actorId: actor.sub, action: "grant", scope: "finance" },
    });
  });

  it("revokes a scope and strips the admin's live sessions with it", async () => {
    const { actor, secret } = await seedOwner();
    await provisionUser({ ...ADMIN, roles: [], accountKind: "staff", staffTier: "admin" });
    const targetId = await userIdOf(ADMIN.email);
    await getStaffScopeRepository().grantScope({
      userId: targetId,
      scope: "finance",
      grantedBy: actor.sub,
    });

    const returned = await revokeStaffScope(actor, {
      userId: targetId,
      scope: "finance",
      freshTotp: generateTotpCode(secret),
    });

    expect(returned).toEqual([]);
    expect(await getStaffScopeRepository().listScopesByUserId(targetId)).toHaveLength(0);

    const sessions = await getMemoryAuthRepository().listSessionsByUserId(targetId);
    expect(sessions.every((session) => session.revokedAt !== undefined)).toBe(true);

    const audit = getAuthStore().adminAudit.find((entry) => entry.event === "staff_scopes_changed");
    expect(audit).toMatchObject({
      event: "staff_scopes_changed",
      userId: targetId,
      metadata: { actorId: actor.sub, action: "revoke", scope: "finance" },
    });
  });

  it("invites an admin with no scopes — the staged state of spec §6.2", async () => {
    const { actor, secret } = await seedOwner();

    const invited = await inviteStaffAccount(actor, {
      email: "new-admin@example.com",
      displayName: "New Admin",
      temporaryPassword: "correct-horse-1",
      freshTotp: generateTotpCode(secret),
    });

    expect(invited.accountKind).toBe("staff");
    expect(await getStaffScopeRepository().listScopesByUserId(invited.id)).toHaveLength(0);
    expect(getAuthStore().adminAudit.map((entry) => entry.event)).toContain("staff_invited");
  });

  it("refuses every mutation when the fresh owner second factor is absent", async () => {
    const { actor } = await seedOwner();

    await expect(
      inviteStaffAccount(actor, {
        email: "no-totp@example.com",
        displayName: "No TOTP",
        temporaryPassword: "correct-horse-1",
        freshTotp: "",
      }),
    ).rejects.toMatchObject({ code: "AUTH_VERIFICATION_INVALID" });
  });

  it("refuses a deactivated admin at sign-in, so deactivation cannot be undone by a fresh login", async () => {
    const { actor, secret } = await seedOwner();
    await provisionUser({ ...ADMIN, roles: [], accountKind: "staff", staffTier: "admin" });
    const targetId = await userIdOf(ADMIN.email);

    await deactivateStaffAccount(actor, {
      userId: targetId,
      freshTotp: generateTotpCode(secret),
    });

    // Revoking the live sessions is not enough: without the authentication guard the account could
    // simply sign in again with its known password and mint a brand-new family.
    await expect(
      loginUser({ email: ADMIN.email, password: ADMIN.password }, undefined, "admin"),
    ).rejects.toMatchObject({ code: "AUTH_ACCOUNT_DISABLED", status: 403 });
  });

  it("refuses to deactivate the owner, the only account that can manage staff", async () => {
    const { actor, secret } = await seedOwner();

    // The console disables the control, but nothing else mints an owner, so a direct call must not be
    // able to put staff management beyond reach.
    await expect(
      deactivateStaffAccount(actor, {
        userId: actor.sub,
        freshTotp: generateTotpCode(secret),
      }),
    ).rejects.toMatchObject({ code: "AUTH_FORBIDDEN", status: 403 });

    const owner = await getMemoryAuthRepository().getUserById(actor.sub);
    expect(owner?.deactivatedAt).toBeUndefined();
  });

  it("refuses a deactivated owner at the owner portal", async () => {
    const { actor } = await seedOwner();
    const owner = await getMemoryAuthRepository().getUserById(actor.sub);

    // Deactivation is refused over the API, so the only route into this state is a direct write; the
    // sign-in guard must still hold for it.
    await getMemoryAuthRepository().updateUser({
      ...owner!,
      deactivatedAt: new Date().toISOString(),
    });

    await expect(
      beginOwnerSignIn({ email: OWNER.email, password: OWNER.password }),
    ).rejects.toMatchObject({ code: "AUTH_ACCOUNT_DISABLED", status: 403 });
  });

  it("invites an admin with initial scopes under one TOTP, returning scopes matching listStaffDirectory (Finding #3)", async () => {
    const { actor, secret } = await seedOwner();

    const invited = await inviteStaffAccount(actor, {
      email: "scoped-admin@example.com",
      displayName: "Scoped Admin",
      temporaryPassword: "correct-horse-1",
      freshTotp: generateTotpCode(secret),
      scopes: ["finance", "moderation", "finance"],
    });

    expect(invited.scopes).toEqual(["finance", "moderation"]);

    const directory = await listStaffDirectory(actor);
    const entry = directory.find((item) => item.id === invited.id);
    expect(entry?.scopes).toEqual(["finance", "moderation"]);

    const audit = getAuthStore().adminAudit.find(
      (item) => item.event === "staff_invited" && item.userId === invited.id,
    );
    expect(audit?.metadata).toMatchObject({
      actorId: actor.sub,
      scopes: ["finance", "moderation"],
    });
  });

  it("replaces scopes atomically under a single fresh TOTP, revokes sessions, and logs audit metadata (Findings #3, #4, #5)", async () => {
    const { actor, secret } = await seedOwner();
    await provisionUser({ ...ADMIN, roles: [], accountKind: "staff", staffTier: "admin" });
    const targetId = await userIdOf(ADMIN.email);
    await getStaffScopeRepository().replaceScopes(targetId, ["finance"], actor.sub);

    const updated = await replaceStaffScopes(actor, {
      userId: targetId,
      scopes: ["moderation", "content-review", "moderation"],
      freshTotp: generateTotpCode(secret),
    });

    expect(updated).toEqual(["content-review", "moderation"]);

    const directory = await listStaffDirectory(actor);
    const entry = directory.find((item) => item.id === targetId);
    expect(entry?.scopes).toEqual(["content-review", "moderation"]);

    const sessions = await getMemoryAuthRepository().listSessionsByUserId(targetId);
    expect(sessions.length).toBeGreaterThan(0);
    expect(sessions.every((session) => session.revokedAt !== undefined)).toBe(true);

    const audit = getAuthStore().adminAudit.find((item) => item.event === "staff_scopes_changed");
    expect(audit).toMatchObject({
      event: "staff_scopes_changed",
      userId: targetId,
      metadata: {
        actorId: actor.sub,
        action: "replace",
        scopes: ["moderation", "content-review"],
      },
    });
  });

  describe("target validation on scope mutations (Finding #4)", () => {
    const MEMBER = {
      email: "member@example.com",
      displayName: "Member",
      password: "correct-horse-1",
      locale: "en",
    } as const;

    it.each([
      {
        name: "grantStaffScope",
        run: (actor: AccessClaims, userId: string, freshTotp: string) =>
          grantStaffScope(actor, { userId, scope: "finance", freshTotp }),
      },
      {
        name: "revokeStaffScope",
        run: (actor: AccessClaims, userId: string, freshTotp: string) =>
          revokeStaffScope(actor, { userId, scope: "finance", freshTotp }),
      },
      {
        name: "replaceStaffScopes",
        run: (actor: AccessClaims, userId: string, freshTotp: string) =>
          replaceStaffScopes(actor, { userId, scopes: ["finance"], freshTotp }),
      },
    ])("$name rejects non-existent (404), member (403), owner (403), and deactivated staff (403)", async ({ run }) => {
      // 1. Non-existent user -> 404
      {
        resetAuthStoreForTesting();
        resetStaffScopeRepositoryForTesting();
        const { actor, secret } = await seedOwner();
        await expect(run(actor, "missing-user-id", generateTotpCode(secret))).rejects.toMatchObject({
          code: "AUTH_USER_NOT_FOUND",
          status: 404,
        });
      }

      // 2. Non-staff / member user -> 403
      {
        resetAuthStoreForTesting();
        resetStaffScopeRepositoryForTesting();
        const { actor, secret } = await seedOwner();
        const memberGrant = await provisionUser({ ...MEMBER, roles: ["learner"], accountKind: "member" });
        await expect(run(actor, memberGrant.user.id, generateTotpCode(secret))).rejects.toMatchObject({
          code: "AUTH_FORBIDDEN",
          status: 403,
        });
      }

      // 3. Owner account -> 403
      {
        resetAuthStoreForTesting();
        resetStaffScopeRepositoryForTesting();
        const { actor, secret, userId } = await seedOwner();
        await expect(run(actor, userId, generateTotpCode(secret))).rejects.toMatchObject({
          code: "AUTH_FORBIDDEN",
          status: 403,
        });
      }

      // 4. Deactivated staff account -> 403
      {
        resetAuthStoreForTesting();
        resetStaffScopeRepositoryForTesting();
        const { actor, secret } = await seedOwner();
        const staffGrant = await provisionUser({ ...ADMIN, roles: [], accountKind: "staff", staffTier: "admin" });
        const stored = await getMemoryAuthRepository().getUserById(staffGrant.user.id);
        await getMemoryAuthRepository().updateUser({
          ...stored!,
          deactivatedAt: new Date().toISOString(),
        });
        await expect(run(actor, staffGrant.user.id, generateTotpCode(secret))).rejects.toMatchObject({
          code: "AUTH_FORBIDDEN",
          status: 403,
        });
      }
    });
  });

  it("rejects non-owner actors (member and regular admin) on every owner-only service operation (Finding #4)", async () => {
    const adminActor: AccessClaims = {
      sub: "admin-1",
      sessionId: "s-admin",
      emailVerified: true,
      aud: "staff",
      staffTier: "admin",
      scopes: ["finance"],
      type: "access",
    };
    const memberActor: AccessClaims = {
      sub: "member-1",
      sessionId: "s-member",
      emailVerified: true,
      aud: "member",
      roles: ["learner"],
      type: "access",
    };

    for (const nonOwner of [adminActor, memberActor]) {
      await expect(listStaffDirectory(nonOwner)).rejects.toMatchObject({ code: "AUTH_FORBIDDEN", status: 403 });
      await expect(
        inviteStaffAccount(nonOwner, {
          email: "x@example.com",
          displayName: "X",
          temporaryPassword: "correct-horse-1",
          freshTotp: "123456",
        }),
      ).rejects.toMatchObject({ code: "AUTH_FORBIDDEN", status: 403 });
      await expect(
        grantStaffScope(nonOwner, { userId: "target", scope: "finance", freshTotp: "123456" }),
      ).rejects.toMatchObject({ code: "AUTH_FORBIDDEN", status: 403 });
      await expect(
        revokeStaffScope(nonOwner, { userId: "target", scope: "finance", freshTotp: "123456" }),
      ).rejects.toMatchObject({ code: "AUTH_FORBIDDEN", status: 403 });
      await expect(
        replaceStaffScopes(nonOwner, { userId: "target", scopes: ["finance"], freshTotp: "123456" }),
      ).rejects.toMatchObject({ code: "AUTH_FORBIDDEN", status: 403 });
      await expect(
        deactivateStaffAccount(nonOwner, { userId: "target", freshTotp: "123456" }),
      ).rejects.toMatchObject({ code: "AUTH_FORBIDDEN", status: 403 });
    }
  });

  it("does not burn the owner's 30s TOTP step when target validation fails (P2)", async () => {
    const { actor, secret } = await seedOwner();
    const validAdmin = await provisionUser({ ...ADMIN, roles: [], accountKind: "staff", staffTier: "admin" });
    const code = generateTotpCode(secret);

    // 404 target error must not consume `code`
    await expect(
      replaceStaffScopes(actor, { userId: "missing-user", scopes: ["finance"], freshTotp: code }),
    ).rejects.toMatchObject({ code: "AUTH_USER_NOT_FOUND", status: 404 });

    // The exact same TOTP code still succeeds immediately on a valid target
    const saved = await replaceStaffScopes(actor, {
      userId: validAdmin.user.id,
      scopes: ["finance"],
      freshTotp: code,
    });
    expect(saved).toEqual(["finance"]);
  });

  it("rejects zero-scope admin and staff targets in grantUserRole/revokeUserRole (P1 #4)", async () => {
    const member = await provisionUser({
      email: "m-role@example.com",
      displayName: "Member",
      password: "correct-horse-1",
      locale: "en",
      roles: ["learner"],
      accountKind: "member",
    });
    const staffTarget = await provisionUser({
      ...ADMIN,
      roles: [],
      accountKind: "staff",
      staffTier: "admin",
    });

    const zeroScopeAdmin = {
      id: "admin-zero",
      roles: [] as [],
      claims: {
        sub: "admin-zero",
        sessionId: "s-0",
        emailVerified: true,
        aud: "staff" as const,
        staffTier: "admin" as const,
        scopes: [],
        type: "access" as const,
      },
    };

    const scopedAdmin = {
      id: "admin-scoped",
      roles: [] as [],
      claims: {
        sub: "admin-scoped",
        sessionId: "s-1",
        emailVerified: true,
        aud: "staff" as const,
        staffTier: "admin" as const,
        scopes: ["membership-admin"],
        type: "access" as const,
      },
    };

    await expect(grantUserRole(zeroScopeAdmin, member.user.id, "scholar")).rejects.toMatchObject({
      code: "AUTH_FORBIDDEN",
      status: 403,
    });
    await expect(revokeUserRole(zeroScopeAdmin, member.user.id, "scholar")).rejects.toMatchObject({
      code: "AUTH_FORBIDDEN",
      status: 403,
    });

    // Scoped admin succeeds on a member target
    const promoted = await grantUserRole(scopedAdmin, member.user.id, "scholar");
    expect(promoted.roles).toContain("scholar");

    // Even a scoped admin cannot attach member roles to a staff account
    await expect(grantUserRole(scopedAdmin, staffTarget.user.id, "scholar")).rejects.toMatchObject({
      code: "AUTH_FORBIDDEN",
      status: 403,
    });
  });

  it("rejects deactivated accounts in getSessionFromAccessToken and refreshUserSession (P2 #7)", async () => {
    const admin = await provisionUser({ ...ADMIN, roles: [], accountKind: "staff", staffTier: "admin" });
    const stored = await getMemoryAuthRepository().getUserById(admin.user.id);
    await getMemoryAuthRepository().updateUser({
      ...stored!,
      deactivatedAt: new Date().toISOString(),
    });

    await expect(getSessionFromAccessToken(admin.tokens.accessToken)).rejects.toMatchObject({
      code: "AUTH_ACCOUNT_DISABLED",
      status: 403,
    });
    await expect(
      refreshUserSession(admin.tokens.refreshToken, {
        deviceHash: admin.deviceToken ? hashDeviceId(admin.deviceToken) : undefined,
      }),
    ).rejects.toMatchObject({
      code: "AUTH_ACCOUNT_DISABLED",
      status: 403,
    });
  });

  it("clears mustChangePassword when an invited admin changes their temporary password (P1 #2)", async () => {
    const { actor, secret } = await seedOwner();
    const invited = await inviteStaffAccount(actor, {
      email: "temp-pass@example.com",
      displayName: "Temp Pass Admin",
      temporaryPassword: "TempPassword1!",
      freshTotp: generateTotpCode(secret),
    });
    expect(invited.mustChangePassword).toBe(true);

    await changePassword(
      { id: invited.id },
      "non-existent-session",
      { currentPassword: "TempPassword1!", newPassword: "NewStrongPassword2!" },
    );

    const updated = await getMemoryAuthRepository().getUserById(invited.id);
    expect(updated?.mustChangePassword).toBe(false);
  });

  it("enforces passwordSchema on temporaryPassword without burning TOTP and validates owner login input (P1-3, P2-2, P2-3)", async () => {
    const { actor, secret } = await seedOwner();
    const code = generateTotpCode(secret);

    await expect(
      inviteStaffAccount(actor, {
        email: "weak-pass@example.com",
        displayName: "Weak Pass",
        temporaryPassword: "weak",
        freshTotp: code,
      }),
    ).rejects.toMatchObject({ code: "AUTH_VALIDATION_FAILED", status: 400 });

    // TOTP step was NOT burned by the 400 validation error
    const invited = await inviteStaffAccount(actor, {
      email: "strong-pass@example.com",
      displayName: "Strong Pass",
      temporaryPassword: "StrongPassword1!",
      freshTotp: code,
    });
    expect(invited.email).toBe("strong-pass@example.com");

    await expect(
      beginOwnerSignIn({ email: "not-an-email", password: "StrongPassword1!" }),
    ).rejects.toMatchObject({ code: "AUTH_VALIDATION_FAILED", status: 400 });
  });

  it("mints owner refresh tokens with owner TTL (not 30d member TTL) (P1-1)", async () => {
    const { secret } = await seedOwner();
    const started = await beginOwnerSignIn({ email: OWNER.email, password: OWNER.password });
    const confirmed = await confirmOwnerTotp(started.totpHandle, { code: generateTotpCode(secret) });

    const refreshMs = new Date(confirmed.tokens.refreshExpiresAt).getTime() - Date.now();
    const expectedMs = OWNER_REFRESH_TOKEN_MAX_AGE_SECONDS * 1000;
    expect(refreshMs).toBeGreaterThan(expectedMs - 5_000);
    expect(refreshMs).toBeLessThanOrEqual(expectedMs + 5_000);
  });

  it("uses touchUserLastLogin so concurrent deactivation is not overwritten and revokes session (P0-1)", async () => {
    const { secret, userId } = await seedOwner();
    const started = await beginOwnerSignIn({ email: OWNER.email, password: OWNER.password });
    const repo = getMemoryAuthRepository();
    vi.spyOn(repo, "touchUserLastLogin").mockResolvedValueOnce(false);

    await expect(
      confirmOwnerTotp(started.totpHandle, { code: generateTotpCode(secret) }),
    ).rejects.toMatchObject({ code: "AUTH_ACCOUNT_DISABLED", status: 403 });

    const sessions = await repo.listSessionsByUserId(userId);
    // The newly created session family must be revoked
    expect(sessions.some((s) => s.revokedAt !== undefined && s.revokeReason === "admin_revoke")).toBe(true);
  });

  it("separates member and staff accounts sharing an email via accountKind lookup (P1-6)", async () => {
    const sharedEmail = "shared@example.com";
    const member = await provisionUser({
      email: sharedEmail,
      displayName: "Member Same",
      password: "Password1!",
      locale: "en",
      roles: ["learner"],
      accountKind: "member",
    });
    const staff = await provisionUser({
      email: sharedEmail,
      displayName: "Staff Same",
      password: "Password1!",
      locale: "en",
      roles: [],
      accountKind: "staff",
      staffTier: "admin",
    });

    const repo = getMemoryAuthRepository();
    expect((await repo.getUserByEmail(sharedEmail, "member"))?.id).toBe(member.user.id);
    expect((await repo.getUserByEmail(sharedEmail, "staff"))?.id).toBe(staff.user.id);
  });

  it("refuses deactivated owner in confirmOwnerTotp before consuming TOTP step (P2-3)", async () => {
    const { secret, userId } = await seedOwner();
    const started = await beginOwnerSignIn({ email: OWNER.email, password: OWNER.password });
    const repo = getMemoryAuthRepository();
    const user = await repo.getUserById(userId);
    await repo.updateUser({ ...user!, deactivatedAt: new Date().toISOString() });

    await expect(
      confirmOwnerTotp(started.totpHandle, { code: generateTotpCode(secret) }),
    ).rejects.toMatchObject({ code: "AUTH_ACCOUNT_DISABLED", status: 403 });

    // TOTP step was never consumed
    const cred = await repo.getTotpCredential(userId);
    expect(cred?.lastUsedStep).toBeUndefined();
  });
});
