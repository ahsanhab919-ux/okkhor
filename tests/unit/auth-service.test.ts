// @vitest-environment node
import { compare, getRounds } from "bcryptjs";
import { vi } from "vitest";

import {
  confirmLoginStepUp,
  confirmPasswordReset,
  DUMMY_PASSWORD_HASH,
  getSessionFromAccessToken,
  listMembers,
  loginUser,
  provisionUser,
  refreshUserSession,
  registerUser,
  removePhoneNumber,
  requestEmailVerification,
  requestPasswordReset,
  requestPhoneVerification,
  setEmail,
  updateProfile,
  verifyEmail,
  verifyPhone,
} from "@/src/modules/identity/application/auth-service";
import { PASSWORD_RESET_MAX_FAILED_ATTEMPTS } from "@/src/modules/identity/domain/auth-config";
import { hashDeviceId } from "@/src/modules/identity/domain/auth-devices";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";
import type { AccessClaims, UserRole } from "@/src/modules/identity/domain/auth-types";
import {
  getAuthStore,
  getMemoryAuthRepository,
  resetAuthStoreForTesting,
} from "@/src/modules/identity/infrastructure/auth-store";
import { resetEphemeralStoreForTesting } from "@/src/modules/platform/infrastructure/ephemeral-store";
import {
  getLastNotificationMessageForTesting,
  resetLogNotificationChannelForTesting,
} from "@/src/modules/platform/infrastructure/log-notification-channel";

/**
 * Counts the opaque-token hashing `requestPasswordReset` performs without changing its behaviour.
 * The unknown-account uniform-timing equaliser is a `hashOpaqueToken` call that mirrors the
 * known-account branch, so intercepting the export is how a deterministic test pins that work
 * instead of measuring wall-clock time.
 */
const hashOpaqueTokenSpy = vi.hoisted(() => vi.fn());

vi.mock("@/src/modules/identity/domain/auth-hash", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/src/modules/identity/domain/auth-hash")>();

  return {
    ...actual,
    hashOpaqueToken: (value: string) => {
      hashOpaqueTokenSpy(value);
      return actual.hashOpaqueToken(value);
    },
  };
});

const LEARNER = {
  email: "member@example.com",
  displayName: "Ahsan Habib",
  password: "Okkhor2026",
  locale: "bn-BD",
} as const;

function lastDeliveredCode(): string {
  const body = getLastNotificationMessageForTesting()?.body ?? "";
  const match = body.match(/\b\d{6}\b/);

  if (!match) {
    throw new Error("No verification code was delivered.");
  }

  return match[0];
}

/**
 * A member whose address is unproven. Registration is now born proven — the sign-up funnel mirrors
 * Netflix and never asks for a confirmation code — so the only way an account reaches the gate is by
 * *changing* its address: `setEmail` clears the verified stamp and re-issues a code.
 */
async function unverifiedMember(email = "moved@example.com") {
  const registered = await registerUser({ ...LEARNER });
  await setEmail({ id: registered.user.id }, { email });

  return registered;
}

describe("auth service", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetLogNotificationChannelForTesting();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("registers an email-first account, hashes the password, and opens a proven session", async () => {
    const result = await registerUser({ ...LEARNER });

    expect(result.user.email).toBe("member@example.com");
    expect(result.user.phoneNumber).toBeUndefined();
    expect(result.tokens.accessToken).toBeTruthy();

    const store = getAuthStore();
    const storedUser = Array.from(store.usersById.values())[0];

    expect(storedUser.passwordHash).not.toBe("Okkhor2026");
    expect(await compare("Okkhor2026", storedUser.passwordHash)).toBe(true);
    // Netflix-shaped sign-up: the account is born proven, so the session opens with no code wall.
    expect(storedUser.emailVerifiedAt).toBeTruthy();
    await expect(getSessionFromAccessToken(result.tokens.accessToken)).resolves.toBeTruthy();
  });

  it("does not interrupt registration with a confirmation code", async () => {
    await registerUser({ ...LEARNER });

    // The funnel never asks for a 6-digit code on sign-up: nothing is delivered and no code is issued.
    expect(getLastNotificationMessageForTesting()).toBeUndefined();
    expect(Array.from(getAuthStore().verificationCodeById.values())).toHaveLength(0);
  });

  it("gates a session whose address changed, and opens it once allowed", async () => {
    const registered = await unverifiedMember();

    await expect(getSessionFromAccessToken(registered.tokens.accessToken)).rejects.toMatchObject({
      code: "AUTH_EMAIL_UNVERIFIED",
      status: 403,
    });

    const session = await getSessionFromAccessToken(registered.tokens.accessToken, { allowUnverified: true });
    expect(session.user.email).toBe("moved@example.com");
  });

  it("provisions a verified account whose session opens without the gate", async () => {
    const provisioned = await provisionUser({ ...LEARNER, email: "scholar@example.com", roles: ["learner"] });

    const session = await getSessionFromAccessToken(provisioned.tokens.accessToken);
    expect(session.user.email).toBe("scholar@example.com");
  });

  it("stores an optional phone number captured at registration", async () => {
    const result = await registerUser({ ...LEARNER, phoneNumber: "01712345678" });

    expect(result.user.phoneNumber).toBe("+8801712345678");
  });

  it("rejects a duplicate email", async () => {
    await provisionUser({ ...LEARNER, roles: ["learner"] });

    await expect(registerUser({ ...LEARNER })).rejects.toMatchObject({
      code: "AUTH_USER_EXISTS",
      status: 409,
    });
  });

  it("rejects invalid credentials", async () => {
    await provisionUser({ ...LEARNER, roles: ["learner"] });

    await expect(
      loginUser({ email: "member@example.com", password: "WrongPassword1" }),
    ).rejects.toBeInstanceOf(AuthError);
  });

  it("uses a valid production-cost dummy hash so an unknown-account login burns the same time", async () => {
    // A malformed literal makes bcrypt.compare return in microseconds, leaking account existence
    // through timing; the dummy must be a real 60-char digest at the production cost (12).
    expect(DUMMY_PASSWORD_HASH).toHaveLength(60);
    expect(getRounds(DUMMY_PASSWORD_HASH)).toBe(12);
    expect(await compare("anything", DUMMY_PASSWORD_HASH)).toBe(false);
  });

  it("rotates refresh sessions", async () => {
    const registration = await provisionUser({ ...LEARNER, roles: ["learner"] });

    const refreshed = await refreshUserSession(registration.tokens.refreshToken, {
      deviceHash: hashDeviceId(registration.deviceToken!),
    });

    expect(refreshed.tokens.refreshToken).not.toBe(registration.tokens.refreshToken);

    const sessions = Array.from(getAuthStore().sessionsById.values());
    expect(sessions.some((session) => session.rotatedAt)).toBe(true);
  });

  it("re-issues the email-verification code and delivers it", async () => {
    const registered = await unverifiedMember();
    const firstCode = lastDeliveredCode();

    await requestEmailVerification({ id: registered.user.id });

    expect(lastDeliveredCode()).not.toBe(firstCode);

    const codes = Array.from(getAuthStore().verificationCodeById.values());
    expect(codes.some((record) => record.usedAt !== undefined)).toBe(true);
  });

  it("redeems the email-verification code and re-mints a verified session", async () => {
    const registered = await unverifiedMember();
    const code = lastDeliveredCode();

    const sessionId = Array.from(getAuthStore().sessionsById.values())[0].id;
    const verified = await verifyEmail({ id: registered.user.id, sessionId }, { code });

    expect(verified.user.emailVerifiedAt).toBeTruthy();
    await expect(getSessionFromAccessToken(verified.tokens.accessToken)).resolves.toBeTruthy();

    const record = Array.from(getAuthStore().verificationCodeById.values())[0];
    expect(record.usedAt).toBeTruthy();
  });

  it("rejects an unknown or already-used email-verification code", async () => {
    const registered = await unverifiedMember();
    const sessionId = Array.from(getAuthStore().sessionsById.values())[0].id;

    await expect(
      verifyEmail({ id: registered.user.id, sessionId }, { code: "000000" }),
    ).rejects.toMatchObject({ code: "AUTH_VERIFICATION_INVALID", status: 400 });

    const code = lastDeliveredCode();
    await verifyEmail({ id: registered.user.id, sessionId }, { code });

    await expect(
      verifyEmail({ id: registered.user.id, sessionId }, { code }),
    ).rejects.toMatchObject({ code: "AUTH_VERIFICATION_INVALID", status: 400 });
  });

  it("resets the password by email code and invalidates existing sessions", async () => {
    await provisionUser({ ...LEARNER, roles: ["learner"] });

    const resetRequest = await requestPasswordReset({ email: "member@example.com" });
    expect(resetRequest.resetTokenPreview).toMatch(/^\d{6}$/);

    await confirmPasswordReset({
      email: "member@example.com",
      token: String(resetRequest.resetTokenPreview),
      newPassword: "Okkhor3030",
    });

    await expect(
      loginUser({ email: "member@example.com", password: "Okkhor2026" }),
    ).rejects.toBeInstanceOf(AuthError);

    // The reset wiped every remembered device, so the next login must step up again (D-8).
    const login = await loginUser({ email: "member@example.com", password: "Okkhor3030" });
    expect(login.status).toBe("step_up_required");
  });

  it("keeps the neutral response and sends nothing for an unknown account", async () => {
    const result = await requestPasswordReset({ email: "missing@example.com" });

    expect(result).toEqual({
      accepted: true,
      message: expect.stringContaining("If the account exists"),
    });
    expect(result.resetTokenPreview).toBeUndefined();
    expect(getLastNotificationMessageForTesting()).toBeUndefined();
  });

  it("swallows a channel failure without changing the neutral response", async () => {
    await provisionUser({ ...LEARNER, phoneNumber: "01712345678", roles: ["learner"] });
    vi.stubEnv("NOTIFICATION_CHANNEL_DRIVER", "sms");
    vi.stubEnv("NOTIFICATION_SMS_WEBHOOK_URL", "https://sms.example/send");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    vi.spyOn(console, "error").mockImplementation(() => {});

    const result = await requestPasswordReset({ email: "member@example.com" });

    expect(result.accepted).toBe(true);
    // A non-log channel never surfaces the code, even when its send fails.
    expect(result.resetTokenPreview).toBeUndefined();
  });

  it("never sends the reset code to an unverified phone", async () => {
    // Captured at registration but never proven, so the number may belong to someone else; the
    // confirm step needs only the code, so delivering it there would hand a stranger a reset token.
    await provisionUser({ ...LEARNER, phoneNumber: "01712345678", roles: ["learner"] });

    await requestPasswordReset({ email: "member@example.com" });

    expect(getLastNotificationMessageForTesting()?.destination.email).toBe("member@example.com");
    expect(getLastNotificationMessageForTesting()?.destination.phoneNumber).toBeUndefined();
  });

  it("also sends the reset code once the phone is verified", async () => {
    const { user } = await provisionUser({ ...LEARNER, roles: ["learner"] });
    await requestPhoneVerification({ id: user.id }, { phoneNumber: "01712345678" });
    await verifyPhone({ id: user.id }, { code: lastDeliveredCode() });
    resetLogNotificationChannelForTesting();

    await requestPasswordReset({ email: "member@example.com" });

    expect(getLastNotificationMessageForTesting()?.destination.phoneNumber).toBe("+8801712345678");
  });

  it("rejects an unknown reset code", async () => {
    await provisionUser({ ...LEARNER, roles: ["learner"] });

    await expect(
      confirmPasswordReset({ email: "member@example.com", token: "000000", newPassword: "Okkhor3030" }),
    ).rejects.toMatchObject({ code: "AUTH_RESET_INVALID", status: 400 });
  });

  it("rejects clearing the required email", async () => {
    const { user } = await provisionUser({ ...LEARNER, roles: ["learner"] });

    await expect(setEmail({ id: user.id }, { email: "" })).rejects.toMatchObject({
      code: "AUTH_VALIDATION_FAILED",
      status: 400,
    });
  });

  it("rejects an invalid email on setEmail", async () => {
    const { user } = await provisionUser({ ...LEARNER, roles: ["learner"] });

    await expect(setEmail({ id: user.id }, { email: "not-an-email" })).rejects.toMatchObject({
      code: "AUTH_VALIDATION_FAILED",
      status: 400,
    });
  });

  it("clears verification and re-issues a code when the email changes", async () => {
    const { user } = await provisionUser({ ...LEARNER, roles: ["learner"] });
    resetLogNotificationChannelForTesting();

    const changed = await setEmail({ id: user.id }, { email: "new@example.com" });

    expect(changed.email).toBe("new@example.com");
    expect(changed.emailVerifiedAt).toBeUndefined();
    expect(getLastNotificationMessageForTesting()?.destination).toEqual({ email: "new@example.com" });
  });

  it("updates the display name and email together", async () => {
    const { user } = await provisionUser({ ...LEARNER, roles: ["learner"] });

    const renamed = await updateProfile({ id: user.id }, { displayName: "Ahsan H. Habib" });
    expect(renamed.displayName).toBe("Ahsan H. Habib");
    expect(renamed.email).toBe("member@example.com");

    const both = await updateProfile({ id: user.id }, { displayName: "Ahsan Habib", email: "new@example.com" });
    expect(both.email).toBe("new@example.com");
    expect(both.emailVerifiedAt).toBeUndefined();
  });

  it("rejects an empty profile update payload", async () => {
    const { user } = await provisionUser({ ...LEARNER, roles: ["learner"] });

    await expect(updateProfile({ id: user.id }, {})).rejects.toMatchObject({
      code: "AUTH_VALIDATION_FAILED",
      status: 400,
    });
  });

  it("treats email case variations as the same account across register, sign-in, and reset", async () => {
    const provisioned = await provisionUser({ ...LEARNER, email: "Rahim@Gmail.com", roles: ["learner"] });

    // The address is normalized to lowercase at the boundary.
    expect(provisioned.user.email).toBe("rahim@gmail.com");
    expect(getAuthStore().usersById.get(provisioned.user.id)?.email).toBe("rahim@gmail.com");

    // Sign-in succeeds with any case variation of the registered address.
    const login = await loginUser(
      { email: "RAHIM@GMAIL.com", password: "Okkhor2026" },
      { deviceHash: hashDeviceId(provisioned.deviceToken!) },
    );

    expect(login.status).toBe("authenticated");
    expect(login.status === "authenticated" ? login.user.id : undefined).toBe(provisioned.user.id);

    // A reset request in a different case still resolves the account (a code is issued).
    const reset = await requestPasswordReset({ email: "RaHiM@gMaIl.CoM" });

    expect(reset.resetTokenPreview).toBeTruthy();

    // A case-variant duplicate registration is blocked.
    await expect(registerUser({ ...LEARNER, email: "rahim@GMAIL.com" })).rejects.toMatchObject({
      code: "AUTH_USER_EXISTS",
      status: 409,
    });
  });

  it("rejects changing the email to one already owned by another account with a 409", async () => {
    const first = await provisionUser({ ...LEARNER, email: "first@example.com", roles: ["learner"] });
    const second = await provisionUser({ ...LEARNER, email: "second@example.com", roles: ["learner"] });

    await expect(setEmail({ id: second.user.id }, { email: "first@example.com" })).rejects.toMatchObject({
      code: "AUTH_USER_EXISTS",
      status: 409,
    });

    // The blocked change left the second account untouched.
    expect(getAuthStore().usersById.get(second.user.id)?.email).toBe("second@example.com");
    expect(getAuthStore().usersById.get(first.user.id)?.email).toBe("first@example.com");

    // A case-variant of another account's address is caught by the same guard.
    await expect(
      updateProfile({ id: second.user.id }, { email: "FIRST@example.com" }),
    ).rejects.toMatchObject({ code: "AUTH_USER_EXISTS", status: 409 });
  });

  it("allows changing an email to an address that is not taken", async () => {
    const { user } = await provisionUser({ ...LEARNER, roles: ["learner"] });

    const changed = await setEmail({ id: user.id }, { email: "brand-new@example.com" });

    expect(changed.email).toBe("brand-new@example.com");
  });
});

describe("password reset hardening", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetLogNotificationChannelForTesting();
    resetEphemeralStoreForTesting();
  });

  it("never confirms an account with another account's reset code (cross-user collision)", async () => {
    await provisionUser({ ...LEARNER, email: "alice@example.com", roles: ["learner"] });
    await provisionUser({ ...LEARNER, email: "bob@example.com", roles: ["learner"] });

    const alice = await requestPasswordReset({ email: "alice@example.com" });
    const aliceCode = String(alice.resetTokenPreview);

    // The code is matched only against the account the submitted email names, so Alice's code can
    // never unlock Bob's account (the cross-account collision this closes).
    await expect(
      confirmPasswordReset({ email: "bob@example.com", token: aliceCode, newPassword: "Okkhor3030" }),
    ).rejects.toMatchObject({ code: "AUTH_RESET_INVALID", status: 400 });

    // Bob's credential is untouched — his original password still authenticates.
    await expect(loginUser({ email: "bob@example.com", password: LEARNER.password })).resolves.toMatchObject({
      status: "step_up_required",
    });

    // Alice's own code still resets Alice, so a legitimate holder is unaffected.
    await expect(
      confirmPasswordReset({ email: "alice@example.com", token: aliceCode, newPassword: "Okkhor3030" }),
    ).resolves.toBeUndefined();
  });

  it("burns the active reset code after the configured number of failed confirms", async () => {
    await provisionUser({ ...LEARNER, roles: ["learner"] });
    const issued = await requestPasswordReset({ email: "member@example.com" });
    const code = String(issued.resetTokenPreview);

    for (let attempt = 0; attempt < PASSWORD_RESET_MAX_FAILED_ATTEMPTS; attempt += 1) {
      await expect(
        confirmPasswordReset({ email: "member@example.com", token: "000000", newPassword: "Okkhor3030" }),
      ).rejects.toMatchObject({ code: "AUTH_RESET_INVALID", status: 400 });
    }

    // The account's code is now spent, so even the true holder must request a fresh one — the
    // 6-digit space cannot be ground against a single account inside the code's validity.
    await expect(
      confirmPasswordReset({ email: "member@example.com", token: code, newPassword: "Okkhor3030" }),
    ).rejects.toMatchObject({ code: "AUTH_RESET_INVALID", status: 400 });
  });

  it("keeps concurrent multi-user resets isolated to their own account", async () => {
    const accounts = ["one@example.com", "two@example.com", "three@example.com"];
    await Promise.all(accounts.map((email) => provisionUser({ ...LEARNER, email, roles: ["learner"] })));

    const issued = await Promise.all(accounts.map((email) => requestPasswordReset({ email })));
    const codes = issued.map((result) => String(result.resetTokenPreview));

    // A code issued to one account is rejected for another, even when the requests interleave.
    await expect(
      confirmPasswordReset({ email: accounts[0], token: codes[1], newPassword: "Okkhor3030" }),
    ).rejects.toMatchObject({ code: "AUTH_RESET_INVALID", status: 400 });

    // Every account still resets with its own code, concurrently.
    await Promise.all(
      accounts.map((email, index) =>
        confirmPasswordReset({ email, token: codes[index], newPassword: "Okkhor3030" }),
      ),
    );

    for (const email of accounts) {
      await expect(loginUser({ email, password: "Okkhor3030" })).resolves.toMatchObject({
        status: "step_up_required",
      });
    }
  });
});

describe("password reset timing uniformity", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetLogNotificationChannelForTesting();
    resetEphemeralStoreForTesting();
    hashOpaqueTokenSpy.mockClear();
  });

  it("runs the same code-hashing work for an unknown address as for a known one", async () => {
    await provisionUser({ ...LEARNER, roles: ["learner"] });

    hashOpaqueTokenSpy.mockClear();
    await requestPasswordReset({ email: "member@example.com" });
    const knownHashes = hashOpaqueTokenSpy.mock.calls.length;

    hashOpaqueTokenSpy.mockClear();
    await requestPasswordReset({ email: "missing@example.com" });
    const unknownHashes = hashOpaqueTokenSpy.mock.calls.length;

    // The unknown branch performs the same hashing work as the known one, so no work-based timing
    // signal separates a real address from a missing one (mirrors the login dummy-hash control).
    expect(knownHashes).toBeGreaterThan(0);
    expect(unknownHashes).toBe(knownHashes);
  });

  it("shows no measurable wall-clock gap between known and unknown reset requests", async () => {
    await provisionUser({ ...LEARNER, roles: ["learner"] });
    const measure = async (email: string) => {
      const started = process.hrtime.bigint();
      await requestPasswordReset({ email });
      return Number(process.hrtime.bigint() - started) / 1_000_000;
    };
    const median = (values: number[]) => {
      const sorted = [...values].sort((a, b) => a - b);
      return sorted[Math.floor(sorted.length / 2)];
    };

    // Warm both paths so lazy work settles before sampling, then interleave the samples so a slow
    // patch of the run affects both equally.
    await measure("member@example.com");
    await measure("missing@example.com");

    const known: number[] = [];
    const unknown: number[] = [];
    for (let sample = 0; sample < 40; sample += 1) {
      known.push(await measure("member@example.com"));
      unknown.push(await measure("missing@example.com"));
    }

    expect(Math.abs(median(known) - median(unknown))).toBeLessThan(5);
  });
});

describe("phone enrollment", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetLogNotificationChannelForTesting();
  });

  it("sets a phone number, clears the verified stamp, and delivers a phone-verify code", async () => {
    const { user } = await provisionUser({ ...LEARNER, roles: ["learner"] });

    const updated = await requestPhoneVerification({ id: user.id }, { phoneNumber: "01712345678" });

    expect(updated.phoneNumber).toBe("+8801712345678");
    expect(updated.phoneVerifiedAt).toBeUndefined();
    expect(getLastNotificationMessageForTesting()?.destination).toEqual({
      phoneNumber: "+8801712345678",
    });

    const codes = Array.from(getAuthStore().verificationCodeById.values());
    expect(codes).toHaveLength(1);
    expect(codes[0].purpose).toBe("phone_verify");
    expect(codes[0].destination).toBe("+8801712345678");
  });

  it("redeems the phone code and stamps phoneVerifiedAt without minting a session", async () => {
    const { user } = await provisionUser({ ...LEARNER, roles: ["learner"] });
    await requestPhoneVerification({ id: user.id }, { phoneNumber: "01712345678" });
    const code = lastDeliveredCode();

    const verified = await verifyPhone({ id: user.id }, { code });

    expect(verified.phoneVerifiedAt).toBeTruthy();
    expect(verified.phoneNumber).toBe("+8801712345678");
    // The phone flow mints no session (D-6): the provisioning session is the only one.
    expect(getAuthStore().sessionsById.size).toBe(1);
    expect(getAuthStore().verificationCodeById.size).toBe(1);
    expect(
      Array.from(getAuthStore().verificationCodeById.values())[0].usedAt,
    ).toBeTruthy();
  });

  it("rejects a wrong phone code", async () => {
    const { user } = await provisionUser({ ...LEARNER, roles: ["learner"] });
    await requestPhoneVerification({ id: user.id }, { phoneNumber: "01712345678" });

    await expect(verifyPhone({ id: user.id }, { code: "000000" })).rejects.toMatchObject({
      code: "AUTH_VERIFICATION_INVALID",
      status: 400,
    });
  });

  it("rejects a code issued for a former number once the phone changes", async () => {
    const { user } = await provisionUser({ ...LEARNER, roles: ["learner"] });
    await requestPhoneVerification({ id: user.id }, { phoneNumber: "01712345678" });
    const staleCode = lastDeliveredCode();

    await requestPhoneVerification({ id: user.id }, { phoneNumber: "01898765432" });

    await expect(verifyPhone({ id: user.id }, { code: staleCode })).rejects.toMatchObject({
      code: "AUTH_VERIFICATION_INVALID",
      status: 400,
    });
  });

  it("refuses a number already owned by another account", async () => {
    await provisionUser({ ...LEARNER, phoneNumber: "01712345678", roles: ["learner"] });
    const { user } = await provisionUser({ ...LEARNER, email: "other@example.com", roles: ["learner"] });

    await expect(
      requestPhoneVerification({ id: user.id }, { phoneNumber: "01712345678" }),
    ).rejects.toMatchObject({ code: "AUTH_USER_EXISTS", status: 409 });
  });

  it("is a no-op when the number is unchanged and already verified", async () => {
    const { user } = await provisionUser({ ...LEARNER, roles: ["learner"] });
    await requestPhoneVerification({ id: user.id }, { phoneNumber: "01712345678" });
    await verifyPhone({ id: user.id }, { code: lastDeliveredCode() });
    resetLogNotificationChannelForTesting();

    const result = await requestPhoneVerification({ id: user.id }, { phoneNumber: "01712345678" });

    expect(result.phoneVerifiedAt).toBeTruthy();
    expect(getLastNotificationMessageForTesting()).toBeUndefined();
  });

  it("removes the phone number and the verified stamp", async () => {
    const { user } = await provisionUser({ ...LEARNER, phoneNumber: "01712345678", roles: ["learner"] });

    const cleared = await removePhoneNumber({ id: user.id });

    expect(cleared.phoneNumber).toBeUndefined();
    expect(cleared.phoneVerifiedAt).toBeUndefined();
  });
});

async function seedMember(
  id: string,
  displayName: string,
  createdAt: string,
  roles: UserRole[] = ["learner"],
  lastLoginAt?: string,
) {
  await getMemoryAuthRepository().createUser({
    id,
    email: `${id}@example.com`,
    displayName,
    locale: "bn-BD",
    roles,
    accountKind: "member",
    createdAt,
    updatedAt: createdAt,
    passwordUpdatedAt: createdAt,
    passwordHash: "seeded-hash",
    lastLoginAt,
  });
}

/** A member's access claims — a member is not staff, so `listMembers` refuses them (spec §6.1). */
function memberClaims(sub: string, roles: UserRole[]): AccessClaims {
  return {
    sub,
    sessionId: "s-" + sub,
    emailVerified: true,
    aud: "member",
    roles,
    type: "access",
  };
}

/** A staff principal's access claims — `listMembers` accepts any staff regardless of scope. */
function staffClaims(sub: string): AccessClaims {
  return {
    sub,
    sessionId: "s-" + sub,
    emailVerified: true,
    aud: "staff",
    staffTier: "admin",
    scopes: [],
    type: "access",
  };
}

describe("listMembers", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
  });

  it("refuses a non-administrator", async () => {
    await expect(
      listMembers({ id: "u-1", roles: ["scholar"], claims: memberClaims("u-1", ["scholar"]) }),
    ).rejects.toMatchObject({
      code: "AUTH_FORBIDDEN",
      status: 403,
    });
  });

  it("returns every member newest first, projected without contact points", async () => {
    await seedMember("m-old", "Earlier Member", "2026-01-05T00:00:00.000Z", ["learner"]);
    await seedMember("m-new", "Later Member", "2026-02-10T00:00:00.000Z", ["scholar"], "2026-03-01T00:00:00.000Z");

    const roster = await listMembers({ id: "u-admin", roles: [], claims: staffClaims("u-admin") });

    expect(roster.map((entry) => entry.displayName)).toEqual(["Later Member", "Earlier Member"]);

    const [newest] = roster;
    expect(newest.roles).toEqual(["scholar"]);
    expect(newest.createdAt).toBe("2026-02-10T00:00:00.000Z");
    expect(newest.lastLoginAt).toBe("2026-03-01T00:00:00.000Z");
    // The projection carries no phone number, email, or password metadata.
    expect(Object.keys(newest).sort()).toEqual(["createdAt", "displayName", "id", "lastLoginAt", "roles"]);
    expect((newest as Record<string, unknown>).phoneNumber).toBeUndefined();
    expect((newest as Record<string, unknown>).email).toBeUndefined();
  });

  it("walks beyond the first page, so a roster larger than one page is not truncated", async () => {
    // The repository returns one bounded page per call; the roster must page through rather than
    // stop at the boundary. `MEMBER_PAGE_SIZE` is 200, so 205 members forces a second read — the
    // shape that the removed `LIMIT 500` silently flattened into a truncated roster.
    const total = 205;

    for (let index = 0; index < total; index += 1) {
      const createdAt = new Date(Date.UTC(2026, 0, 1, 0, 0, index)).toISOString();
      await seedMember(
        `m-page-${String(index).padStart(3, "0")}`,
        `Paged Member ${index}`,
        createdAt,
      );
    }

    const roster = await listMembers({ id: "u-admin", roles: [], claims: staffClaims("u-admin") });

    expect(roster).toHaveLength(total);
    // Newest first, continuing across the page boundary.
    expect(roster[0]?.id).toBe("m-page-204");
    expect(roster[total - 1]?.id).toBe("m-page-000");
  });
});

describe("login step-up", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetLogNotificationChannelForTesting();
  });

  it("requires step-up for an unknown device and mints no session", async () => {
    await provisionUser({ ...LEARNER, roles: ["learner"] });
    const before = getAuthStore().sessionsById.size;

    const result = await loginUser({ email: LEARNER.email, password: LEARNER.password });

    expect(result.status).toBe("step_up_required");
    if (result.status === "step_up_required") {
      expect(result.destinations.email).toBe("m•••@example.com");
    }
    expect(getAuthStore().sessionsById.size).toBe(before);
    expect(lastDeliveredCode()).toMatch(/^\d{6}$/);
  });

  it("routes an admin to TOTP enrolment instead of email step-up, even on a known device", async () => {
    const provisioned = await provisionUser({
      ...LEARNER,
      roles: [],
      accountKind: "staff",
      staffTier: "admin",
    });
    const before = getAuthStore().sessionsById.size;

    const result = await loginUser(
      { email: LEARNER.email, password: LEARNER.password },
      { deviceHash: hashDeviceId(provisioned.deviceToken!) },
      "admin",
    );

    // WP-C C2/C3/C4: an admin never receives an email/SMS `login_stepup` code; the first sign-in
    // forces authenticator enrolment and hands back a secret plus a copyable `otpauth://` URI.
    expect(result.status).toBe("totp_enroll_required");

    if (result.status === "totp_enroll_required") {
      expect(result.secret).toMatch(/^[A-Z2-7]+$/);
      expect(result.otpAuthUri).toContain("otpauth://totp/");
      expect(result.adminToken).toBeTruthy();
    }

    const user = Array.from(getAuthStore().usersById.values())[0];
    expect(await getMemoryAuthRepository().getLatestVerificationCode(user.id, "login_stepup")).toBeUndefined();
    expect(getAuthStore().sessionsById.size).toBe(before);
  });

  it("trusts the device on confirm and skips step-up on the next login", async () => {
    await provisionUser({ ...LEARNER, roles: ["learner"] });

    const first = await loginUser({ email: LEARNER.email, password: LEARNER.password });
    if (first.status !== "step_up_required") throw new Error("expected step-up");

    const granted = await confirmLoginStepUp(first.stepUpToken, { code: lastDeliveredCode() });
    expect(granted.status).toBe("authenticated");
    expect(granted.deviceToken).toBeTruthy();

    const second = await loginUser(
      { email: LEARNER.email, password: LEARNER.password },
      { deviceHash: hashDeviceId(granted.deviceToken!) },
    );
    expect(second.status).toBe("authenticated");
  });

  it("rejects a wrong step-up code", async () => {
    await provisionUser({ ...LEARNER, roles: ["learner"] });
    const first = await loginUser({ email: LEARNER.email, password: LEARNER.password });
    if (first.status !== "step_up_required") throw new Error("expected step-up");

    await expect(confirmLoginStepUp(first.stepUpToken, { code: "000000" })).rejects.toMatchObject({
      code: "AUTH_VERIFICATION_INVALID",
      status: 400,
    });
  });
});
