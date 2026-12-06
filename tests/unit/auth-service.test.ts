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
import { hashDeviceId } from "@/src/modules/identity/domain/auth-devices";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";
import type { UserRole } from "@/src/modules/identity/domain/auth-types";
import {
  getAuthStore,
  getMemoryAuthRepository,
  resetAuthStoreForTesting,
} from "@/src/modules/identity/infrastructure/auth-store";
import {
  getLastNotificationMessageForTesting,
  resetLogNotificationChannelForTesting,
} from "@/src/modules/platform/infrastructure/log-notification-channel";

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

  it("registers an email-first account, hashes the password, and opens an unverified session", async () => {
    const result = await registerUser({ ...LEARNER });

    expect(result.user.email).toBe("member@example.com");
    expect(result.user.phoneNumber).toBeUndefined();
    expect(result.tokens.accessToken).toBeTruthy();

    const store = getAuthStore();
    const storedUser = Array.from(store.usersById.values())[0];

    expect(storedUser.passwordHash).not.toBe("Okkhor2026");
    expect(await compare("Okkhor2026", storedUser.passwordHash)).toBe(true);
    expect(storedUser.emailVerifiedAt).toBeUndefined();
  });

  it("delivers a 6-digit email-verification code on registration", async () => {
    await registerUser({ ...LEARNER });

    expect(lastDeliveredCode()).toMatch(/^\d{6}$/);
    expect(getLastNotificationMessageForTesting()?.destination).toEqual({ email: "member@example.com" });

    const codes = Array.from(getAuthStore().verificationCodeById.values());
    expect(codes).toHaveLength(1);
    expect(codes[0].purpose).toBe("email_verify");
  });

  it("gates an unverified session and opens it once allowed", async () => {
    const registered = await registerUser({ ...LEARNER });

    await expect(getSessionFromAccessToken(registered.tokens.accessToken)).rejects.toMatchObject({
      code: "AUTH_EMAIL_UNVERIFIED",
      status: 403,
    });

    const session = await getSessionFromAccessToken(registered.tokens.accessToken, { allowUnverified: true });
    expect(session.user.email).toBe("member@example.com");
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
    const registered = await registerUser({ ...LEARNER });
    const firstCode = lastDeliveredCode();

    await requestEmailVerification({ id: registered.user.id });

    expect(lastDeliveredCode()).not.toBe(firstCode);

    const codes = Array.from(getAuthStore().verificationCodeById.values());
    expect(codes.some((record) => record.usedAt !== undefined)).toBe(true);
  });

  it("redeems the email-verification code and re-mints a verified session", async () => {
    const registered = await registerUser({ ...LEARNER });
    const code = lastDeliveredCode();

    const sessionId = Array.from(getAuthStore().sessionsById.values())[0].id;
    const verified = await verifyEmail({ id: registered.user.id, sessionId }, { code });

    expect(verified.user.emailVerifiedAt).toBeTruthy();
    await expect(getSessionFromAccessToken(verified.tokens.accessToken)).resolves.toBeTruthy();

    const record = Array.from(getAuthStore().verificationCodeById.values())[0];
    expect(record.usedAt).toBeTruthy();
  });

  it("rejects an unknown or already-used email-verification code", async () => {
    const registered = await registerUser({ ...LEARNER });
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
      confirmPasswordReset({ token: "000000", newPassword: "Okkhor3030" }),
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
    createdAt,
    updatedAt: createdAt,
    passwordUpdatedAt: createdAt,
    passwordHash: "seeded-hash",
    lastLoginAt,
  });
}

describe("listMembers", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
  });

  it("refuses a non-administrator", async () => {
    await expect(listMembers({ id: "u-1", roles: ["scholar"] })).rejects.toMatchObject({
      code: "AUTH_FORBIDDEN",
      status: 403,
    });
  });

  it("returns every member newest first, projected without contact points", async () => {
    await seedMember("m-old", "Earlier Member", "2026-01-05T00:00:00.000Z", ["learner"]);
    await seedMember("m-new", "Later Member", "2026-02-10T00:00:00.000Z", ["scholar"], "2026-03-01T00:00:00.000Z");

    const roster = await listMembers({ id: "u-admin", roles: ["admin"] });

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
    const provisioned = await provisionUser({ ...LEARNER, roles: ["admin"] });
    const before = getAuthStore().sessionsById.size;

    const result = await loginUser(
      { email: LEARNER.email, password: LEARNER.password },
      { deviceHash: hashDeviceId(provisioned.deviceToken!) },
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
