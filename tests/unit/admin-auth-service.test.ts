// @vitest-environment node
import { vi } from "vitest";

import {
  confirmAdminRecovery,
  confirmAdminTotp,
  confirmTotpEnrollment,
  listAdminAudit,
  loginUser,
  provisionUser,
} from "@/src/modules/identity/application/auth-service";
import { decryptTotpSecret } from "@/src/modules/identity/domain/admin-totp";
import { isAdminTotpBypassEnabled } from "@/src/modules/identity/domain/auth-config";
import type { AccessClaims } from "@/src/modules/identity/domain/auth-types";
import { generateTotpCode } from "@/src/modules/identity/domain/totp";
import {
  getAuthStore,
  getMemoryAuthRepository,
  resetAuthStoreForTesting,
} from "@/src/modules/identity/infrastructure/auth-store";
import { resetLogNotificationChannelForTesting } from "@/src/modules/platform/infrastructure/log-notification-channel";

const ADMIN = {
  email: "admin@example.com",
  displayName: "Root Admin",
  password: "Okkhor2026",
  locale: "en",
} as const;

function firstUserId(): string {
  return Array.from(getAuthStore().usersById.values())[0].id;
}

/** A staff principal's claims, for the `listAdminAudit` scope guard (`audit-viewer`). */
function staffClaims(sub: string, scopes: string[]): AccessClaims {
  return {
    sub,
    sessionId: "s-" + sub,
    emailVerified: true,
    aud: "staff",
    staffTier: "admin",
    scopes,
    type: "access",
  };
}

/** A member's claims — a member holds no staff scope, so `listAdminAudit` refuses them. */
function memberClaims(sub: string): AccessClaims {
  return {
    sub,
    sessionId: "s-" + sub,
    emailVerified: true,
    aud: "member",
    roles: ["learner"],
    type: "access",
  };
}

/** Signs an existing admin in and returns the enrolment branch (secret + handle). */
async function beginEnrolment() {
  const result = await loginUser({ email: ADMIN.email, password: ADMIN.password }, undefined, "admin");

  if (result.status !== "totp_enroll_required") {
    throw new Error(`expected totp_enroll_required, got ${result.status}`);
  }

  return result;
}

/** Completes enrolment and returns the secret plus the freshly minted recovery codes. */
async function enrolAdmin() {
  const pending = await beginEnrolment();
  const grant = await confirmTotpEnrollment(pending.adminToken, {
    code: generateTotpCode(pending.secret),
  });

  return { secret: pending.secret, recoveryCodes: grant.recoveryCodes };
}

describe("admin auth service", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetLogNotificationChannelForTesting();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("forces authenticator enrolment on the first admin sign-in and audits it", async () => {
    await provisionUser({ ...ADMIN, roles: [], accountKind: "staff", staffTier: "admin" });
    const before = getAuthStore().sessionsById.size;

    const result = await beginEnrolment();

    expect(result.otpAuthUri).toContain("otpauth://totp/");
    const events = getAuthStore().adminAudit.map((entry) => entry.event);
    expect(events).toContain("password_ok");
    expect(events).toContain("totp_enroll_started");
    // No session is minted and no email/SMS code is issued while the factor is unproven.
    expect(getAuthStore().sessionsById.size).toBe(before);
  });

  it("enrols an admin, mints a session, and returns ten single-use recovery codes", async () => {
    await provisionUser({ ...ADMIN, roles: [], accountKind: "staff", staffTier: "admin" });
    const pending = await beginEnrolment();

    const grant = await confirmTotpEnrollment(pending.adminToken, {
      code: generateTotpCode(pending.secret),
    });

    expect(grant.status).toBe("authenticated");
    expect(grant.user.email).toBe(ADMIN.email);
    expect(grant.recoveryCodes).toHaveLength(10);
    expect(new Set(grant.recoveryCodes).size).toBe(10);

    const stored = await getMemoryAuthRepository().getRecoveryCodesByUserId(firstUserId());
    expect(stored).toHaveLength(10);
    expect(getAuthStore().adminAudit.map((entry) => entry.event)).toContain("totp_enrolled");
  });

  it("rejects a wrong enrolment code and audits the failure", async () => {
    await provisionUser({ ...ADMIN, roles: [], accountKind: "staff", staffTier: "admin" });
    const pending = await beginEnrolment();

    await expect(
      confirmTotpEnrollment(pending.adminToken, { code: "000000" }),
    ).rejects.toMatchObject({ code: "AUTH_VERIFICATION_INVALID", status: 400 });

    const user = Array.from(getAuthStore().usersById.values())[0];
    const credential = await getMemoryAuthRepository().getTotpCredential(user.id);
    expect(credential?.confirmedAt).toBeUndefined();
    expect(getAuthStore().adminAudit.map((entry) => entry.event)).toContain("totp_failure");
  });

  it("stores one pending secret when two first-time sign-ins race", async () => {
    await provisionUser({ ...ADMIN, roles: [], accountKind: "staff", staffTier: "admin" });
    const repository = getMemoryAuthRepository();
    const readCredential = repository.getTotpCredential.bind(repository);
    let reads = 0;

    // Recreate the race window: both callers read "no credential" before either write lands, so an
    // unconditional upsert would let each mint its own secret and the later write would win.
    vi.spyOn(repository, "getTotpCredential").mockImplementation(async (userId) => {
      reads += 1;

      return reads <= 2 ? undefined : readCredential(userId);
    });

    const [first, second] = await Promise.all([beginEnrolment(), beginEnrolment()]);

    // The loser is handed the secret the account actually holds, never its own discarded mint.
    expect(first.secret).toBe(second.secret);
    const stored = await readCredential(firstUserId());
    expect(decryptTotpSecret(stored!.secretCiphertext)).toBe(first.secret);
  });

  it("lets only one of two concurrent enrolment confirmations win", async () => {
    await provisionUser({ ...ADMIN, roles: [], accountKind: "staff", staffTier: "admin" });
    const repository = getMemoryAuthRepository();
    const pending = await beginEnrolment();
    const code = generateTotpCode(pending.secret);

    // Freeze the pending credential so both callers observe an unclaimed enrolment, exactly as they
    // would in the race the conditional claim guards.
    const pendingCredential = await repository.getTotpCredential(firstUserId());
    vi.spyOn(repository, "getTotpCredential").mockResolvedValue(pendingCredential);

    const outcomes = await Promise.all([
      confirmTotpEnrollment(pending.adminToken, { code }).then(
        () => "granted" as const,
        (error: unknown) => error,
      ),
      confirmTotpEnrollment(pending.adminToken, { code }).then(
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
    const stored = await getMemoryAuthRepository().getRecoveryCodesByUserId(firstUserId());
    expect(stored).toHaveLength(10);
  });

  it("routes a confirmed admin to the authenticator challenge", async () => {
    await provisionUser({ ...ADMIN, roles: [], accountKind: "staff", staffTier: "admin" });
    await enrolAdmin();

    const result = await loginUser({ email: ADMIN.email, password: ADMIN.password }, undefined, "admin");

    expect(result.status).toBe("totp_required");
    if (result.status === "totp_required") {
      expect(result.adminToken).toBeTruthy();
    }
  });

  it("honors the admin TOTP bypass only outside production", () => {
    vi.stubEnv("ADMIN_TOTP_BYPASS", "true");

    vi.stubEnv("NODE_ENV", "development");
    expect(isAdminTotpBypassEnabled()).toBe(true);

    vi.stubEnv("NODE_ENV", "test");
    expect(isAdminTotpBypassEnabled()).toBe(true);

    // Production ignores the flag entirely, so a leaked local env file cannot weaken a deployment.
    vi.stubEnv("NODE_ENV", "production");
    expect(isAdminTotpBypassEnabled()).toBe(false);

    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("ADMIN_TOTP_BYPASS", "");
    expect(isAdminTotpBypassEnabled()).toBe(false);
  });

  it("signs an admin in without the authenticator when the dev bypass is enabled", async () => {
    await provisionUser({ ...ADMIN, roles: [], accountKind: "staff", staffTier: "admin" });
    // NODE_ENV stays "test" here (non-production); the gate is `NODE_ENV !== "production"`.
    vi.stubEnv("ADMIN_TOTP_BYPASS", "true");

    const result = await loginUser({ email: ADMIN.email, password: ADMIN.password }, undefined, "admin");

    expect(result.status).toBe("authenticated");
    const events = getAuthStore().adminAudit.map((entry) => entry.event);
    expect(events).toContain("totp_bypass");
    expect(events).not.toContain("totp_enroll_started");
  });

  it("confirms a valid authenticator code and mints a session", async () => {
    await provisionUser({ ...ADMIN, roles: [], accountKind: "staff", staffTier: "admin" });

    // Freeze `Date` so the enrolment step is deterministic, then advance one period: enrolment now
    // spends the code it verified, so the sign-in must present the *next* step's code.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-06-01T00:00:00.000Z"));
    const { secret } = await enrolAdmin();

    const challenge = await loginUser({ email: ADMIN.email, password: ADMIN.password }, undefined, "admin");
    if (challenge.status !== "totp_required") throw new Error("expected totp_required");

    vi.setSystemTime(new Date("2026-06-01T00:00:30.000Z"));
    const grant = await confirmAdminTotp(challenge.adminToken, { code: generateTotpCode(secret) });

    expect(grant.status).toBe("authenticated");
    expect(grant.user.email).toBe(ADMIN.email);
    expect(getAuthStore().adminAudit.map((entry) => entry.event)).toContain("totp_success");
  });

  it("spends the enrolment code so it cannot authorize an immediate sign-in", async () => {
    await provisionUser({ ...ADMIN, roles: [], accountKind: "staff", staffTier: "admin" });

    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-06-01T00:00:00.000Z"));

    const pending = await beginEnrolment();
    const code = generateTotpCode(pending.secret);
    await confirmTotpEnrollment(pending.adminToken, { code });

    // The same step, presented at the challenge seconds later, is the code enrolment just spent.
    const challenge = await loginUser({ email: ADMIN.email, password: ADMIN.password }, undefined, "admin");
    if (challenge.status !== "totp_required") throw new Error("expected totp_required");

    await expect(confirmAdminTotp(challenge.adminToken, { code })).rejects.toMatchObject({
      code: "AUTH_VERIFICATION_INVALID",
      status: 400,
    });
  });

  it("refuses an older step once a newer one has been spent", async () => {
    await provisionUser({ ...ADMIN, roles: [], accountKind: "staff", staffTier: "admin" });

    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-06-01T00:00:00.000Z"));
    const { secret } = await enrolAdmin();

    // The step enrolment just spent; still inside the ±1 window at the next step.
    const spentStepCode = generateTotpCode(secret);

    vi.setSystemTime(new Date("2026-06-01T00:00:30.000Z"));
    const challenge = await loginUser({ email: ADMIN.email, password: ADMIN.password }, undefined, "admin");
    if (challenge.status !== "totp_required") throw new Error("expected totp_required");
    await confirmAdminTotp(challenge.adminToken, { code: generateTotpCode(secret) });

    // A newer step is now spent, so the older code is a replay even though the window still matches it.
    const replay = await loginUser({ email: ADMIN.email, password: ADMIN.password }, undefined, "admin");
    if (replay.status !== "totp_required") throw new Error("expected totp_required");
    await expect(confirmAdminTotp(replay.adminToken, { code: spentStepCode })).rejects.toMatchObject({
      code: "AUTH_VERIFICATION_INVALID",
      status: 400,
    });
  });

  it("rejects a replayed authenticator step", async () => {
    await provisionUser({ ...ADMIN, roles: [], accountKind: "staff", staffTier: "admin" });

    // Freeze time so the confirm and its replay land in the same 30-second step. The clock is set
    // before enrolment so the step it spends is deterministic.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-06-01T00:00:00.000Z"));
    const { secret } = await enrolAdmin();

    vi.setSystemTime(new Date("2026-06-01T00:00:30.000Z"));
    const challenge = await loginUser({ email: ADMIN.email, password: ADMIN.password }, undefined, "admin");
    if (challenge.status !== "totp_required") throw new Error("expected totp_required");

    const code = generateTotpCode(secret);
    await confirmAdminTotp(challenge.adminToken, { code });

    await expect(confirmAdminTotp(challenge.adminToken, { code })).rejects.toMatchObject({
      code: "AUTH_VERIFICATION_INVALID",
      status: 400,
    });
  });

  it("redeems a recovery code once and refuses the same code again", async () => {
    await provisionUser({ ...ADMIN, roles: [], accountKind: "staff", staffTier: "admin" });
    const { recoveryCodes } = await enrolAdmin();
    const [recoveryCode] = recoveryCodes;

    const first = await loginUser({ email: ADMIN.email, password: ADMIN.password }, undefined, "admin");
    if (first.status !== "totp_required") throw new Error("expected totp_required");
    const granted = await confirmAdminRecovery(first.adminToken, { code: recoveryCode });
    expect(granted.status).toBe("authenticated");

    const second = await loginUser({ email: ADMIN.email, password: ADMIN.password }, undefined, "admin");
    if (second.status !== "totp_required") throw new Error("expected totp_required");
    await expect(confirmAdminRecovery(second.adminToken, { code: recoveryCode })).rejects.toMatchObject({
      code: "AUTH_VERIFICATION_INVALID",
      status: 400,
    });

    const events = getAuthStore().adminAudit.map((entry) => entry.event);
    expect(events).toContain("recovery_success");
    expect(events).toContain("recovery_failure");
  });

  it("refuses a session when a concurrent request already consumed the recovery code", async () => {
    await provisionUser({ ...ADMIN, roles: [], accountKind: "staff", staffTier: "admin" });
    const { recoveryCodes } = await enrolAdmin();
    const [recoveryCode] = recoveryCodes;

    const challenge = await loginUser({ email: ADMIN.email, password: ADMIN.password }, undefined, "admin");
    if (challenge.status !== "totp_required") throw new Error("expected totp_required");
    const sessionsBefore = getAuthStore().sessionsById.size;

    // Simulate the race the atomic UPDATE guards: the row still reads as unused, but a
    // concurrent request has already stamped it, so the consume reports "not this caller".
    vi.spyOn(getMemoryAuthRepository(), "consumeRecoveryCode").mockResolvedValueOnce(false);

    await expect(
      confirmAdminRecovery(challenge.adminToken, { code: recoveryCode }),
    ).rejects.toMatchObject({ code: "AUTH_VERIFICATION_INVALID", status: 400 });

    // The losing caller mints no session and records a failure, not a success.
    expect(getAuthStore().sessionsById.size).toBe(sessionsBefore);
    const events = getAuthStore().adminAudit.map((entry) => entry.event);
    expect(events).toContain("recovery_failure");
    expect(events).not.toContain("recovery_success");
  });

  it("normalizes a recovery code before matching", async () => {
    await provisionUser({ ...ADMIN, roles: [], accountKind: "staff", staffTier: "admin" });
    const { recoveryCodes } = await enrolAdmin();
    const [recoveryCode] = recoveryCodes;

    const challenge = await loginUser({ email: ADMIN.email, password: ADMIN.password }, undefined, "admin");
    if (challenge.status !== "totp_required") throw new Error("expected totp_required");

    const grant = await confirmAdminRecovery(challenge.adminToken, {
      code: recoveryCode.toLowerCase().replace("-", " "),
    });

    expect(grant.status).toBe("authenticated");
  });

  it("lists the admin audit trail for an admin and refuses a non-admin", async () => {
    await provisionUser({ ...ADMIN, roles: [], accountKind: "staff", staffTier: "admin" });
    await beginEnrolment();

    const admin = { id: firstUserId(), roles: [], claims: staffClaims(firstUserId(), ["audit-viewer"]) };
    const entries = await listAdminAudit(admin);
    expect(entries.length).toBeGreaterThan(0);
    expect(entries[0].createdAt.localeCompare(entries[entries.length - 1].createdAt)).toBeGreaterThanOrEqual(0);

    await expect(
      listAdminAudit({ id: admin.id, roles: [], claims: memberClaims(admin.id) }),
    ).rejects.toMatchObject({
      code: "AUTH_FORBIDDEN",
      status: 403,
    });
  });
});
