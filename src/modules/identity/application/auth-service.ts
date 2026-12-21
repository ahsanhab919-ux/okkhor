import { randomUUID } from "node:crypto";

import { compare, hash } from "bcryptjs";
import { ZodError } from "zod";

import {
  recordLoginCodeFailure,
  recordPasswordResetFailure,
} from "@/src/modules/identity/application/auth-rate-limit";
import {
  decryptTotpSecret,
  encryptTotpSecret,
  generateRecoveryCodes,
  normalizeRecoveryCode,
} from "@/src/modules/identity/domain/admin-totp";
import {
  ACCESS_TOKEN_MAX_AGE_SECONDS,
  ADMIN_RECOVERY_CODE_COUNT,
  ADMIN_TOTP_MAX_AGE_SECONDS,
  EMAIL_VERIFICATION_MAX_AGE_SECONDS,
  LOGIN_CODE_MAX_AGE_SECONDS,
  LOGIN_STEPUP_MAX_AGE_SECONDS,
  MAX_ACTIVE_SESSIONS,
  MAX_ACTIVE_SESSIONS_ADMIN,
  MAX_ACTIVE_SESSIONS_OWNER,
  OWNER_ACCESS_TOKEN_MAX_AGE_SECONDS,
  OWNER_REFRESH_TOKEN_MAX_AGE_SECONDS,
  PASSWORD_RESET_MAX_AGE_SECONDS,
  PHONE_VERIFICATION_MAX_AGE_SECONDS,
  REFRESH_TOKEN_MAX_AGE_SECONDS,
  isAdminTotpBypassEnabled,
} from "@/src/modules/identity/domain/auth-config";
import {
  generateVerificationCode,
  type VerificationCodePurpose,
} from "@/src/modules/identity/domain/auth-codes";
import {
  generateDeviceId,
  hashDeviceId,
  maskDestination,
} from "@/src/modules/identity/domain/auth-devices";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";
import { constantTimeEqualsHex, hashOpaqueToken } from "@/src/modules/identity/domain/auth-hash";
import { classifyDevice } from "@/src/modules/identity/domain/device-classification";
import { hasScope, isOwner, isStaff, ownerScopeSet } from "@/src/modules/identity/domain/staff-authorization";
import type { StaffScope } from "@/src/modules/identity/domain/staff-scopes";
import { buildOtpAuthUri, generateTotpSecret, verifyTotpCode } from "@/src/modules/identity/domain/totp";
import { checkPasswordBreached } from "@/src/modules/identity/infrastructure/password-breach";
import {
  signAccessToken,
  signAdminTotpToken,
  signRefreshToken,
  signStepUpToken,
  verifyAccessToken,
  verifyAdminTotpToken,
  verifyRefreshToken,
  verifyStepUpToken,
} from "@/src/modules/identity/domain/auth-jwt";
import {
  adminRecoveryCodeSchema,
  type AdminRecoveryCodeInput,
  adminTotpCodeSchema,
  type AdminTotpCodeInput,
  deactivateStaffSchema,
  type EmailVerificationConfirmInput,
  emailVerificationConfirmSchema,
  inviteStaffSchema,
  type LoginCodeConfirmInput,
  loginCodeConfirmSchema,
  type LoginCodeRequestInput,
  loginCodeRequestSchema,
  type LoginInput,
  loginStepUpConfirmSchema,
  type LoginStepUpConfirmInput,
  loginSchema,
  ownerSignInSchema,
  ownerTotpConfirmSchema,
  ownerTotpEnrollSchema,
  type PasswordChangeInput,
  passwordChangeSchema,
  type PasswordResetConfirmInput,
  passwordResetConfirmSchema,
  type PasswordResetRequestInput,
  passwordResetRequestSchema,
  type PhoneEnrollmentInput,
  phoneEnrollmentSchema,
  type PhoneVerificationConfirmInput,
  phoneVerificationConfirmSchema,
  type ProfileEmailUpdateInput,
  profileEmailUpdateSchema,
  type ProfileUpdateInput,
  profileUpdateSchema,
  type ProvisionedUser,
  type ProvisionUserInput,
  provisionUserSchema,
  type RegisteredUser,
  type RegistrationInput,
  registrationSchema,
} from "@/src/modules/identity/domain/auth-schemas";
import type {
  AccessClaims,
  AccountKind,
  ActiveSessionSummary,
  AdminAuditEvent,
  AdminAuditRecord,
  AuthDeviceRecord,
  AuthSessionRecord,
  AuthSuccess,
  LoginActivityOutcome,
  LoginActivitySummary,
  MemberRosterEntry,
  PublicProfile,
  StaffDirectoryEntry,
  StaffTier,
  TotpCredentialRecord,
  UserProfile,
  UserProfileLabel,
  UserRecord,
  UserRole,
  VerificationCodeRecord,
} from "@/src/modules/identity/domain/auth-types";
import { getAuthRepository } from "@/src/modules/identity/infrastructure/auth-repository";
import { getStaffScopeRepository } from "@/src/modules/identity/infrastructure/staff-scope-repository";
import type { NotificationChannel, NotificationDestination, NotificationMessage } from "@/src/modules/platform/domain/notification-types";
import type { OutboxEventInput } from "@/src/modules/platform/domain/outbox-event";
import { getNotificationChannels } from "@/src/modules/platform/infrastructure/notification-channel";

const PASSWORD_SALT_ROUNDS = process.env.NODE_ENV === "test" ? 4 : 12;

function toIsoDate(secondsFromNow: number) {
  return new Date(Date.now() + secondsFromNow * 1000).toISOString();
}

/**
 * Sends a message through every resolved channel, isolating failures: a failing channel is logged
 * and never thrown, so it cannot stop another channel and never changes the caller's response
 * (`password-reset-delivery-slice.md` §7, §9).
 */
async function deliverNotification(channels: NotificationChannel[], message: NotificationMessage) {
  if (channels.length === 0) {
    console.error("[notification] No delivery channel is configured; the message was not sent.");
    return;
  }

  await Promise.all(
    channels.map(async (channel) => {
      try {
        await channel.send(message);
      } catch (error) {
        console.error(`[notification] ${channel.kind} delivery failed.`, error);
      }
    }),
  );
}

function sanitizeUser(user: UserRecord): UserProfile {
  const { passwordHash: _passwordHash, ...profile } = user;

  return profile;
}

function parseSchema<T>(schema: { parse: (value: unknown) => T }, value: unknown): T {
  try {
    return schema.parse(value);
  } catch (error) {
    if (error instanceof ZodError) {
      const detail = error.issues[0]?.message || "Authentication request failed validation.";
      throw new AuthError(detail, "AUTH_VALIDATION_FAILED", 400, {
        issues: error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        })),
      });
    }

    throw error;
  }
}

async function assertPasswordNotBreached(password: string): Promise<void> {
  if (await checkPasswordBreached(password)) {
    throw new AuthError(
      "Choose a different password — this one has appeared in a known data breach.",
      "AUTH_PASSWORD_BREACHED",
      400,
    );
  }
}

export type AuthSessionGrant = AuthSuccess & {
  /** The raw `okkhor_device` value to set when the use case minted a new device; absent otherwise. */
  deviceToken?: string;
  /**
   * `true` when this call **created** a device (never for a remembered one). The
   * `security_new_device` producer's trigger (`account-identity-hub-design.md` §5.1, §5.4).
   */
  deviceCreated?: boolean;
  /**
   * The resolved device's id — the `security_new_device` dedupe key, so one notice is sent per
   * device. Never serialized to a response (the routes pick only `status`/`user`/`tokenMeta`).
   */
  deviceId?: string;
};

/**
 * The non-session branches of a login (D-14): 200 bodies, never errors. Members get the email/SMS
 * `step_up_required` branch; administrators (WP-C, C2/C4) get `totp_required` when their authenticator
 * is confirmed, or `totp_enroll_required` — carrying the fresh secret and a copyable `otpauth://` URI
 * — on the first sign-in or while enrolment is pending.
 *
 * Two member branches still mint a session but ask the sign-in screen to do something before it sends
 * the member onward: `email_unverified` (the address is unproven, so the screen offers verification or
 * a password reset instead of the destination) and `authenticated` with `nextAction: "choose_plan"`
 * (the member is proven but holds no active plan, so the screen routes to the plan chooser).
 */
export type LoginResult =
  | (AuthSessionGrant & { status: "authenticated"; nextAction?: "choose_plan" })
  | (AuthSessionGrant & { status: "email_unverified" })
  | {
      status: "step_up_required";
      stepUpToken: string;
      destinations: { email: string; phoneNumber?: string };
    }
  | { status: "totp_required"; adminToken: string }
  | { status: "totp_enroll_required"; adminToken: string; secret: string; otpAuthUri: string };

/**
 * Shared sign-in options for the create/login/step-up use cases. `deviceContext` carries the
 * composition-root device facts and `resolveDeviceLimit` is an injected port, so `identity` never
 * imports `membership` (module-boundaries rule).
 */
export type DeviceSignInOptions = {
  /** The presented device token, already hashed (`hashDeviceId`) by the caller. */
  deviceHash?: string;
  /** Composition-root-supplied device facts for a device created during this call. */
  deviceContext?: { userAgent?: string | null; lastIp?: string };
  /**
   * Composition-root port: the member's plan device cap, or `undefined` for no cap. Injected so
   * `identity` never imports `membership` (module-boundaries rule).
   */
  resolveDeviceLimit?: (userId: string) => Promise<number | undefined>;
  /**
   * Composition-root port: whether the member already holds an active plan. Injected for the same
   * reason as `resolveDeviceLimit`, so `identity` never imports `membership`. Absent → the sign-in
   * carries no plan nudge (a portal that has no plans to sell simply omits the port).
   */
  resolveHasActivePlan?: (userId: string) => Promise<boolean>;
};

type SessionLineage = {
  familyId: string;
  parentSessionId?: string;
  deviceId?: string;
};

/**
 * Mints one refresh-token row inside a family and its matching access/refresh token pair (2d §6.3).
 * Every family has exactly one live row; a rotation creates a successor with `parentSessionId` set.
 */
async function mintSession(user: UserRecord, lineage: SessionLineage): Promise<AuthSuccess> {
  // A deactivated account must never receive a session again, whatever path reached here (sign-in,
  // step-up, second-factor confirm, refresh). `deactivateStaffAccount` marks the account and revokes
  // its live families, but without this guard the account could simply sign in once more and mint a
  // fresh family — so the marker is enforced at issuance, not only at deactivation time.
  assertAccountActive(user);

  const repository = getAuthRepository();
  const sessionId = randomUUID();
  const now = new Date().toISOString();
  const audience: AccountKind = user.accountKind;
  const accessToken = await signAccessToken(
    sanitizeUser(user),
    sessionId,
    audience,
    audience === "staff" ? await scopesForStaff(user) : [],
  );
  const accessMaxAge =
    user.staffTier === "owner" ? OWNER_ACCESS_TOKEN_MAX_AGE_SECONDS : ACCESS_TOKEN_MAX_AGE_SECONDS;
  const refreshMaxAge =
    user.staffTier === "owner" ? OWNER_REFRESH_TOKEN_MAX_AGE_SECONDS : REFRESH_TOKEN_MAX_AGE_SECONDS;
  const refreshToken = await signRefreshToken(user.id, sessionId, lineage.deviceId, refreshMaxAge);
  const accessExpiresAt = toIsoDate(accessMaxAge);
  const refreshExpiresAt = toIsoDate(refreshMaxAge);

  const session: AuthSessionRecord = {
    id: sessionId,
    userId: user.id,
    familyId: lineage.familyId,
    audience,
    parentSessionId: lineage.parentSessionId,
    deviceId: lineage.deviceId,
    refreshTokenHash: hashOpaqueToken(refreshToken),
    createdAt: now,
    lastSeenAt: now,
    expiresAt: refreshExpiresAt,
  };

  await repository.createSession(session);
  const touched = await repository.touchUserLastLogin(user.id, now);
  if (!touched) {
    await repository.revokeSessionsByFamilyId(lineage.familyId, "admin_revoke");
    throw new AuthError("This account has been deactivated.", "AUTH_ACCOUNT_DISABLED", 403);
  }
  user.lastLoginAt = now;
  user.updatedAt = now;

  return {
    user: sanitizeUser(user),
    tokens: { accessToken, refreshToken, accessExpiresAt, refreshExpiresAt },
  };
}

/** The scope set a staff token carries: the owner's full set, otherwise the granted scopes (§6.3). */
async function scopesForStaff(user: UserRecord): Promise<string[]> {
  if (user.staffTier === "owner") {
    return ownerScopeSet();
  }

  const grants = await getStaffScopeRepository().listScopesByUserId(user.id);

  return grants.map((grant) => grant.scope);
}

/**
 * Throws `AUTH_DEVICE_LIMIT_REACHED` when a *new* device would exceed the plan's cap. This is the
 * friendly *pre-check*, evaluated before a step-up code is sent so a member at their cap learns
 * immediately; it is advisory only — the authoritative check is the atomic
 * `createDeviceWithinLimit`, which serializes concurrent sign-ins (device-limit race fix).
 */
async function assertDeviceCapacity(user: UserRecord, options?: DeviceSignInOptions) {
  if (user.accountKind === "staff") {
    return;
  }

  const limit = await options?.resolveDeviceLimit?.(user.id);

  if (limit === undefined) {
    return;
  }

  const devices = await getAuthRepository().listDevicesByUserId(user.id);

  if (devices.length >= limit) {
    throw deviceLimitExceeded();
  }
}

/** The single refusal for a cap-exceeded new device, shared by the pre-check and the atomic store. */
function deviceLimitExceeded(): AuthError {
  return new AuthError(
    "You have reached your plan's device limit. Remove a device to continue.",
    "AUTH_DEVICE_LIMIT_REACHED",
    409,
  );
}

/**
 * The `security.new_device` event for a freshly-stored device. The device id is the dedupe key, so
 * the notice is sent once per device; the instant is not needed because the recipient sees the
 * device name, not a time (`transactional-outbox-design.md` §8).
 */
function newDeviceEvent(record: AuthDeviceRecord): OutboxEventInput {
  return {
    type: "security.new_device",
    payload: { userId: record.userId, deviceId: record.id, deviceName: record.deviceName ?? "" },
    dedupeKey: `security_new_device:${record.id}`,
  };
}

/**
 * Resolves the device for a family birth: a presented hash that is already known is reused (and
 * touched); otherwise a fresh opaque id is generated, hashed, classified, stored, and returned raw
 * so the route can set `okkhor_device` (2d §6.5, D-9). A *new* device is gated by the plan's cap
 * **atomically** at insert time (`createDeviceWithinLimit`), so two concurrent sign-ins cannot both
 * pass the check; an already-remembered device always signs in (OD4 grandfathering).
 */
async function resolveDevice(
  user: UserRecord,
  options?: DeviceSignInOptions,
): Promise<{ id: string; token?: string; created: boolean } | undefined> {
  const repository = getAuthRepository();
  const now = new Date().toISOString();
  const classification = classifyDevice(options?.deviceContext?.userAgent);
  const limit = user.accountKind === "staff" ? undefined : await options?.resolveDeviceLimit?.(user.id);

  if (options?.deviceHash) {
    const known = await repository.getDeviceByUserAndHash(user.id, options.deviceHash);

    if (known) {
      await repository.touchDevice(known.id, now);
      return { id: known.id, created: false };
    }

    const record: AuthDeviceRecord = {
      id: randomUUID(),
      userId: user.id,
      deviceHash: options.deviceHash,
      createdAt: now,
      lastSeenAt: now,
      firstSeenAt: now,
      deviceType: classification.deviceType,
      deviceName: classification.suggestedName,
      userAgent: options.deviceContext?.userAgent ?? undefined,
      lastIp: options.deviceContext?.lastIp,
    };

    if (!(await repository.createDeviceWithinLimit(record, limit, newDeviceEvent(record)))) {
      throw deviceLimitExceeded();
    }

    return { id: record.id, created: true };
  }

  const raw = generateDeviceId();
  const record: AuthDeviceRecord = {
    id: randomUUID(),
    userId: user.id,
    deviceHash: hashDeviceId(raw),
    createdAt: now,
    lastSeenAt: now,
    firstSeenAt: now,
    deviceType: classification.deviceType,
    deviceName: classification.suggestedName,
    userAgent: options?.deviceContext?.userAgent ?? undefined,
    lastIp: options?.deviceContext?.lastIp,
  };

  if (!(await repository.createDeviceWithinLimit(record, limit, newDeviceEvent(record)))) {
    throw deviceLimitExceeded();
  }

  return { id: record.id, token: raw, created: true };
}

/** The concurrent-session cap by account (spec §4.4): 2 owner, 5 admin, 10 member. */
function sessionLimitFor(user: UserRecord): number {
  if (user.staffTier === "owner") {
    return MAX_ACTIVE_SESSIONS_OWNER;
  }

  return user.staffTier === "admin" ? MAX_ACTIVE_SESSIONS_ADMIN : MAX_ACTIVE_SESSIONS;
}

/**
 * Enforces the active-family cap before a family is born (2d §6.4). Live families are the rows that
 * are neither revoked nor rotated; the least-recently-used one (largest `now − lastSeenAt`) is evicted
 * with reason `cap_evicted`. The family about to be minted is newest, so it is never the evictee.
 */
async function enforceSessionCap(user: UserRecord) {
  const repository = getAuthRepository();
  const cap = sessionLimitFor(user);
  const sessions = await repository.listSessionsByUserId(user.id);
  const live = new Map<string, AuthSessionRecord>();

  for (const session of sessions) {
    if (session.revokedAt || session.rotatedAt) {
      continue;
    }

    const seen = live.get(session.familyId);

    if (!seen || session.lastSeenAt > seen.lastSeenAt) {
      live.set(session.familyId, session);
    }
  }

  const victims = Array.from(live.values())
    .sort((a, b) => a.lastSeenAt.localeCompare(b.lastSeenAt))
    .slice(0, Math.max(live.size - cap + 1, 0));

  for (const victim of victims) {
    await repository.revokeSessionsByFamilyId(victim.familyId, "cap_evicted");
  }
}

/** Births a new family root (login / registration / step-up confirm) with the cap applied first. */
async function birthSessionFamily(
  user: UserRecord,
  options?: DeviceSignInOptions & { deviceId?: string },
): Promise<AuthSessionGrant> {
  await enforceSessionCap(user);

  const device = options?.deviceId
    ? { id: options.deviceId, created: false }
    : await resolveDevice(user, options);
  const grant = await mintSession(user, { familyId: randomUUID(), deviceId: device?.id });

  return {
    ...grant,
    ...(device?.token ? { deviceToken: device.token } : {}),
    ...(device ? { deviceCreated: device.created, deviceId: device.id } : {}),
  };
}

async function getUserByPhone(phoneNumber: string, accountKind?: AccountKind) {
  return getAuthRepository().getUserByPhone(phoneNumber, accountKind);
}

async function getUserByEmail(email: string, accountKind?: AccountKind) {
  return getAuthRepository().getUserByEmail(email, accountKind);
}

/**
 * The id of the account owning `email`, or `undefined`. Composition-root seam for the
 * `security_reset_requested` producer (`account-identity-hub-design.md` §5.1, §5.4). Never
 * surfaced on a response — the reset route's body is the same neutral message either way, so this
 * is never an existence oracle.
 */
export async function getUserIdByEmail(email: string): Promise<string | undefined> {
  const user = await getUserByEmail(email);

  return user?.id;
}

async function getSessionOrThrow(sessionId: string) {
  const session = await getAuthRepository().getSessionById(sessionId);

  if (!session || session.revokedAt || new Date(session.expiresAt).getTime() <= Date.now()) {
    throw new AuthError("Session is invalid or expired.", "AUTH_UNAUTHORIZED", 401);
  }

  return session;
}

type IssuedVerificationCode = {
  code: string;
  expiresAt: string;
};

async function issueVerificationCode(
  user: UserRecord,
  purpose: VerificationCodePurpose,
  destination: string,
  maxAgeSeconds: number,
  event?: OutboxEventInput,
): Promise<IssuedVerificationCode> {
  const repository = getAuthRepository();
  const prior = await repository.getLatestVerificationCode(user.id, purpose);

  if (prior && !prior.usedAt) {
    prior.usedAt = new Date().toISOString();
    await repository.updateVerificationCode(prior);
  }

  const code = generateVerificationCode();
  const record: VerificationCodeRecord = {
    id: randomUUID(),
    userId: user.id,
    purpose,
    destination,
    codeHash: hashOpaqueToken(code),
    createdAt: new Date().toISOString(),
    expiresAt: toIsoDate(maxAgeSeconds),
  };

  await repository.createVerificationCode(record, event);

  return { code, expiresAt: record.expiresAt };
}

async function issueAndDeliverEmailVerification(user: UserRecord) {
  const { code } = await issueVerificationCode(
    user,
    "email_verify",
    user.email,
    EMAIL_VERIFICATION_MAX_AGE_SECONDS,
  );
  const expiresInMinutes = Math.round(EMAIL_VERIFICATION_MAX_AGE_SECONDS / 60);

  await deliverNotification(getNotificationChannels(), {
    destination: { email: user.email },
    subject: "Verify your Okkhor email address",
    body: `Your Okkhor verification code is ${code}. It expires in ${expiresInMinutes} minutes. If you did not request this, you can ignore this message.`,
  });
}

async function issueAndDeliverPhoneVerification(user: UserRecord, phoneNumber: string) {
  const { code } = await issueVerificationCode(
    user,
    "phone_verify",
    phoneNumber,
    PHONE_VERIFICATION_MAX_AGE_SECONDS,
  );
  const expiresInMinutes = Math.round(PHONE_VERIFICATION_MAX_AGE_SECONDS / 60);

  await deliverNotification(getNotificationChannels(), {
    destination: { phoneNumber },
    subject: "Verify your Okkhor mobile number",
    body: `Your Okkhor verification code is ${code}. It expires in ${expiresInMinutes} minutes. If you did not request this, you can ignore this message.`,
  });
}

/** Issues and delivers a `login_stepup` code to the email and (when proven) the mobile (2d §6.5). */
async function issueLoginStepUp(user: UserRecord): Promise<{
  stepUpToken: string;
  destinations: { email: string; phoneNumber?: string };
}> {
  const { code } = await issueVerificationCode(
    user,
    "login_stepup",
    user.email,
    LOGIN_STEPUP_MAX_AGE_SECONDS,
  );
  const expiresInMinutes = Math.round(LOGIN_STEPUP_MAX_AGE_SECONDS / 60);
  const verifiedPhone = user.phoneVerifiedAt ? user.phoneNumber : undefined;

  await deliverNotification(getNotificationChannels(), {
    destination: { email: user.email, phoneNumber: verifiedPhone },
    subject: "Your Okkhor sign-in code",
    body: `Your Okkhor sign-in code is ${code}. It expires in ${expiresInMinutes} minutes. If you did not try to sign in, change your password.`,
  });

  return {
    stepUpToken: await signStepUpToken(user.id),
    destinations: {
      email: maskDestination(user.email),
      ...(verifiedPhone ? { phoneNumber: maskDestination(verifiedPhone) } : {}),
    },
  };
}

/** The composition-root device facts an admin audit row records, if any (`DeviceSignInOptions`). */
function adminAuditContext(options?: DeviceSignInOptions): { userAgent?: string; ip?: string } {
  return {
    userAgent: options?.deviceContext?.userAgent ?? undefined,
    ip: options?.deviceContext?.lastIp,
  };
}

/**
 * Appends one admin authn audit row (`2026-12-05-admin-signin-hardening-design.md` §7). Best-effort
 * by design: a logging failure is reported and swallowed so it can never block or fail a sign-in.
 */
async function recordAdminAudit(
  event: AdminAuditEvent,
  details: { userId?: string; ip?: string; userAgent?: string; metadata?: Record<string, unknown> },
): Promise<void> {
  const record: AdminAuditRecord = {
    id: randomUUID(),
    userId: details.userId,
    event,
    ip: details.ip,
    userAgent: details.userAgent,
    metadata: details.metadata ?? {},
    createdAt: new Date().toISOString(),
  };

  try {
    await getAuthRepository().createAdminAudit(record);
  } catch (error) {
    console.error("[admin-auth] audit write failed.", error);
  }
}

/**
 * Mints and stores a first-time pending authenticator credential with an insert-if-absent write,
 * returning the credential that is *persisted* afterwards. Two concurrent first-time sign-ins would
 * otherwise each mint a secret through `upsertTotpCredential` and the later write would win, so one
 * caller would show a secret the account does not hold — and a delayed write could even clear an
 * enrolment another call had already confirmed. Returns `undefined` when the credential is now
 * confirmed, so the caller prompts for a code from the authenticator that won the race instead of
 * serving a secret this account does not hold.
 */
async function beginPendingTotpEnrollment(
  userId: string,
  now: string,
  auditContext: { userAgent?: string; ip?: string },
): Promise<TotpCredentialRecord | undefined> {
  const repository = getAuthRepository();
  const secretCiphertext = encryptTotpSecret(generateTotpSecret());
  const created = await repository.initializeTotpCredential({
    userId,
    secretCiphertext,
    createdAt: now,
    updatedAt: now,
  });

  if (created) {
    await recordAdminAudit("totp_enroll_started", { userId, ...auditContext });

    return { userId, secretCiphertext, createdAt: now, updatedAt: now };
  }

  // A concurrent sign-in stored a credential first. Hand back *its* pending secret so this caller
  // enrols the authenticator the account actually holds; if that sign-in has already confirmed it,
  // there is nothing to enrol and the caller prompts for a code.
  const existing = await repository.getTotpCredential(userId);

  return existing && !existing.confirmedAt ? existing : undefined;
}

/**
 * The admin second-factor entry (WP-C, C2/C3/C4): an administrator never receives an email/SMS
 * `login_stepup` code. A confirmed authenticator routes to `totp_required`; a first sign-in — or one
 * whose enrolment was started but never confirmed — forces enrolment and returns the secret plus a
 * copyable `otpauth://` URI. Both branches hand back only a short-lived `admin_totp` handle; no
 * session is minted until the factor is proven.
 */
async function beginAdminSignIn(user: UserRecord, options?: DeviceSignInOptions): Promise<LoginResult> {
  const repository = getAuthRepository();
  await recordAdminAudit("password_ok", { userId: user.id, ...adminAuditContext(options) });

  // Development-only bypass (auth-config gate): with the flag set and not in production, skip the
  // possession factor so a developer is not forced to pair an authenticator. Audited distinctly so
  // the trail records why no code was requested; production never reaches this branch.
  if (isAdminTotpBypassEnabled()) {
    await recordAdminAudit("totp_bypass", { userId: user.id, ...adminAuditContext(options) });
    const grant = await birthSessionFamily(user, options);
    return { status: "authenticated", ...grant };
  }

  const credential = await repository.getTotpCredential(user.id);

  if (credential?.confirmedAt) {
    return { status: "totp_required", adminToken: await signAdminTotpToken(user.id) };
  }

  // A pending enrolment keeps its secret so a half-finished authenticator entry stays valid; only a
  // brand-new enrolment mints (and audits) a fresh secret, stored insert-if-absent.
  const now = new Date().toISOString();
  const pending = credential ?? (await beginPendingTotpEnrollment(user.id, now, adminAuditContext(options)));

  if (!pending) {
    // A concurrent sign-in confirmed the authenticator in the gap, so there is no pending secret to
    // hand back; prompt for a code from the authenticator that sign-in finished setting up.
    return { status: "totp_required", adminToken: await signAdminTotpToken(user.id) };
  }

  const secret = decryptTotpSecret(pending.secretCiphertext);

  return {
    status: "totp_enroll_required",
    adminToken: await signAdminTotpToken(user.id),
    secret,
    otpAuthUri: buildOtpAuthUri({ secret, accountName: user.email, issuer: "Okkhor" }),
  };
}

/** The owner's second-factor offer (spec §4.4): a code prompt, or a first-time enrolment. */
export type OwnerSecondFactorOffer =
  | { status: "totp_required"; totpHandle: string }
  | { status: "totp_enroll_required"; totpHandle: string; secret: string; otpAuthUri: string };

/**
 * The owner's second-factor entry, consumed by `beginOwnerSignIn` — the owner twin of
 * `beginAdminSignIn` — with one deliberate difference: the `isAdminTotpBypassEnabled()` check that
 * opens that function is **absent** here, so a local env file can never weaken the owner's sign-in
 * (§4.4). The handle is the same signed `admin_totp` JWT, carried under the owner's own cookie by the
 * route.
 */
async function issueOwnerTotpPending(user: UserRecord): Promise<OwnerSecondFactorOffer> {
  const repository = getAuthRepository();
  await recordAdminAudit("password_ok", { userId: user.id });

  const credential = await repository.getTotpCredential(user.id);

  if (credential?.confirmedAt) {
    return { status: "totp_required", totpHandle: await signAdminTotpToken(user.id) };
  }

  // A pending enrolment keeps its secret so a half-finished authenticator entry stays valid; only a
  // first-time enrolment mints one, stored insert-if-absent so two concurrent sign-ins cannot each
  // mint a secret and leave one caller showing a secret the account does not hold.
  const now = new Date().toISOString();
  const pending = credential ?? (await beginPendingTotpEnrollment(user.id, now, {}));

  if (!pending) {
    // A concurrent sign-in confirmed the authenticator in the gap; prompt for a code from it rather
    // than serve a secret this account does not hold.
    return { status: "totp_required", totpHandle: await signAdminTotpToken(user.id) };
  }

  const secret = decryptTotpSecret(pending.secretCiphertext);

  return {
    status: "totp_enroll_required",
    totpHandle: await signAdminTotpToken(user.id),
    secret,
    otpAuthUri: buildOtpAuthUri({ secret, accountName: user.email, issuer: "Okkhor" }),
  };
}

/** Re-verifies the owner's password for the `/auth/owner` route, which has no prior verification. */
async function verifyOwnerCredential(input: { email: string; password: string }): Promise<UserRecord> {
  const user = await getUserByEmail(input.email, "staff");
  const valid = user ? await compare(input.password, user.passwordHash) : false;

  if (!user || !valid) {
    await compare(input.password, DUMMY_PASSWORD_HASH).catch(() => false);

    throw new AuthError("Invalid email or password.", "AUTH_INVALID_CREDENTIALS", 401);
  }

  return user;
}

/**
 * The owner's first factor (spec §4.4). The owner's TOTP is **always** required: `ADMIN_TOTP_BYPASS`
 * is checked nowhere on this path, so a local env file can never weaken the owner sign-in.
 */
export async function beginOwnerSignIn(input: {
  email: string;
  password: string;
}): Promise<OwnerSecondFactorOffer> {
  const parsed = parseSchema(ownerSignInSchema, input);
  const user = await verifyOwnerCredential(parsed);

  assertPortal("owner", user);

  // The owner path has no session yet — refuse a deactivated owner here rather than after the
  // second factor, so a disabled owner never even receives a TOTP prompt.
  assertAccountActive(user);

  return issueOwnerTotpPending(user);
}

/** Loads the account behind an owner handle, refusing anything that is not the staff owner (§4.4). */
async function requireOwner(userId: string): Promise<UserRecord> {
  const user = await getAuthRepository().getUserById(userId);

  if (!user || user.accountKind !== "staff" || user.staffTier !== "owner") {
    throw new AuthError("Owner privileges are required.", "AUTH_FORBIDDEN", 403);
  }

  return user;
}

/**
 * Reports whether a signed `admin_totp` handle belongs to the staff owner, without verifying a code,
 * consuming a replay step, or minting a session. The admin portal refuses the owner (§4.4), but
 * `confirmAdminTotp` neither gates on the tier nor otherwise knows it — so the caller must ask this
 * *before* confirming. Checking afterwards leaves the single-use code step spent and a session family
 * born for a portal the owner never signs in to.
 */
export async function isOwnerTotpHandle(adminToken: string): Promise<boolean> {
  const { userId } = await verifyAdminTotpToken(adminToken);
  const user = await getAuthRepository().getUserById(userId);

  return user?.accountKind === "staff" && user.staffTier === "owner";
}

/**
 * Verifies a fresh second factor for an owner (spec §4.4). A `code` is checked against the account's
 * confirmed authenticator with the replay guard `confirmAdminTotp` applies; a `recoveryCode` is
 * consumed single-use exactly as `confirmAdminRecovery` does. Either a valid code or a valid recovery
 * code is required, so no mutation runs on a stale or absent factor.
 */
export async function assertOwnerSecondFactor(
  userId: string,
  input: { code?: string; recoveryCode?: string },
  options?: DeviceSignInOptions,
): Promise<void> {
  const repository = getAuthRepository();
  const credential = await repository.getTotpCredential(userId);

  if (!credential?.confirmedAt) {
    throw new AuthError("Authenticator verification is not available.", "AUTH_UNAUTHORIZED", 401);
  }

  if (input.recoveryCode) {
    const presentedHash = hashOpaqueToken(normalizeRecoveryCode(input.recoveryCode));
    const codes = await repository.getRecoveryCodesByUserId(userId);
    const match = codes.find(
      (code) => !code.usedAt && constantTimeEqualsHex(code.codeHash, presentedHash),
    );

    if (!match || !(await repository.consumeRecoveryCode(match.id, new Date().toISOString()))) {
      // A spend by a concurrent request between the read and this consume refuses the session rather
      // than redeeming a spent code twice — the guard `confirmAdminRecovery` applies.
      await recordAdminAudit("recovery_failure", { userId, ...adminAuditContext(options) });
      throw new AuthError("The recovery code is invalid.", "AUTH_VERIFICATION_INVALID", 400);
    }

    await recordAdminAudit("recovery_success", { userId, ...adminAuditContext(options) });
    return;
  }

  if (!input.code) {
    throw new AuthError("The code is invalid or expired.", "AUTH_VERIFICATION_INVALID", 400);
  }

  const secret = decryptTotpSecret(credential.secretCiphertext);
  const result = verifyTotpCode(secret, input.code);
  const step = result.valid ? result.step : undefined;
  // The guard is monotonic, not equality: with a ±1 verifier window, a code for step N is still
  // accepted after step N+1 was spent, so testing equality with `lastUsedStep` would let the older
  // code be redeemed a second time.
  const replay =
    step !== undefined && credential.lastUsedStep !== undefined && step <= credential.lastUsedStep;

  if (step === undefined || replay) {
    await recordAdminAudit("totp_failure", {
      userId,
      metadata: { reason: replay ? "replay" : "mismatch" },
      ...adminAuditContext(options),
    });
    throw new AuthError("The code is invalid or expired.", "AUTH_VERIFICATION_INVALID", 400);
  }

  // Consume the step as a compare-and-set: two requests holding the same code both read a stale
  // `lastUsedStep` above, so the store — not the check — decides the winner. A request that loses is
  // refused exactly as a replay would be.
  const consumed = await repository.consumeTotpStep(userId, step, new Date().toISOString());

  if (!consumed) {
    await recordAdminAudit("totp_failure", {
      userId,
      metadata: { reason: "replay" },
      ...adminAuditContext(options),
    });
    throw new AuthError("The code is invalid or expired.", "AUTH_VERIFICATION_INVALID", 400);
  }

  await recordAdminAudit("totp_success", { userId, ...adminAuditContext(options) });
}

/**
 * Proves the owner's pending (unconfirmed) authenticator secret and, on success, stamps it confirmed
 * and issues a fresh batch of single-use recovery codes — the enrolment twin of
 * `confirmTotpEnrollment`. The codes are returned in plaintext exactly once; only their hashes are
 * stored.
 */
async function confirmOwnerPendingSecret(
  userId: string,
  code: string,
  options?: DeviceSignInOptions,
): Promise<string[]> {
  const repository = getAuthRepository();
  const credential = await repository.getTotpCredential(userId);

  if (!credential || credential.confirmedAt) {
    throw new AuthError("Authenticator enrolment is not available.", "AUTH_UNAUTHORIZED", 401);
  }

  const secret = decryptTotpSecret(credential.secretCiphertext);
  const result = verifyTotpCode(secret, code);

  if (!result.valid) {
    await recordAdminAudit("totp_failure", {
      userId,
      metadata: { stage: "enrol" },
      ...adminAuditContext(options),
    });
    throw new AuthError("The code is invalid or expired.", "AUTH_VERIFICATION_INVALID", 400);
  }

  const now = new Date().toISOString();

  // Claim the enrolment before writing anything: only the request that flips `confirmed_at` from NULL
  // mints the recovery codes and continues to a session. The read-then-`upsertTotpCredential` this
  // replaces let two concurrent confirmations both observe a pending credential, each replace the
  // other's recovery-code batch, and both return a session. The spent step rides along with the claim,
  // so proving the pending secret still burns that code — it cannot then be replayed to authorize an
  // immediate sign-in or mutation (the single-use guarantee the steady-state confirm applies).
  const claimed = await repository.claimTotpEnrollment(userId, result.step, now);

  if (!claimed) {
    // Another confirmation already spent this pending enrolment; refuse rather than mint a second
    // session or replace its recovery-code batch.
    await recordAdminAudit("totp_failure", {
      userId,
      metadata: { stage: "enrol", reason: "claimed" },
      ...adminAuditContext(options),
    });
    throw new AuthError("Authenticator enrolment is not available.", "AUTH_UNAUTHORIZED", 401);
  }

  const recoveryCodes = generateRecoveryCodes(ADMIN_RECOVERY_CODE_COUNT);

  await repository.deleteRecoveryCodesByUserId(userId);
  await repository.createRecoveryCodes(
    recoveryCodes.map((value) => ({
      id: randomUUID(),
      userId,
      codeHash: hashOpaqueToken(normalizeRecoveryCode(value)),
      createdAt: now,
    })),
  );
  await recordAdminAudit("totp_enrolled", { userId, ...adminAuditContext(options) });

  return recoveryCodes;
}

/**
 * The owner's steady-state second factor — the twin of `confirmAdminTotp`. It resolves the device
 * exactly as the admin path does (so an owner sign-in records a device and honours the device cap),
 * and the handle travels in `okkhor_owner_totp`, never the body.
 */
export async function confirmOwnerTotp(
  ownerToken: string,
  input: { code?: string; recoveryCode?: string },
  options?: DeviceSignInOptions,
): Promise<AuthSessionGrant & { status: "authenticated" }> {
  const parsed = parseSchema(ownerTotpConfirmSchema, input);
  const { userId } = await verifyAdminTotpToken(ownerToken);
  const user = await requireOwner(userId);
  assertAccountActive(user);

  await assertOwnerSecondFactor(userId, parsed, options);

  return { status: "authenticated", ...(await birthSessionFamily(user, options)) };
}

/**
 * The owner's first-time enrolment — the twin of `confirmTotpEnrollment`. It proves the pending
 * secret, stamps the credential confirmed, and returns the ten single-use recovery codes in plaintext
 * exactly once.
 */
export async function confirmOwnerEnrollment(
  ownerToken: string,
  input: { code: string },
  options?: DeviceSignInOptions,
): Promise<AuthSessionGrant & { status: "authenticated"; recoveryCodes: string[] }> {
  const parsed = parseSchema(ownerTotpEnrollSchema, input);
  const { userId } = await verifyAdminTotpToken(ownerToken);
  const user = await requireOwner(userId);
  assertAccountActive(user);

  const recoveryCodes = await confirmOwnerPendingSecret(userId, parsed.code, options);

  return { status: "authenticated", ...(await birthSessionFamily(user, options)), recoveryCodes };
}

/** Creates a scoped staff account with a temporary password the invitee must change (§6.4 step 1). */
async function createStaffAccount(input: {
  email: string;
  displayName: string;
  temporaryPassword: string;
  mustChangePassword: boolean;
}): Promise<UserProfile> {
  const repository = getAuthRepository();
  const email = input.email.trim().toLowerCase();

  if (await getUserByEmail(email, "staff")) {
    throw new AuthError("A user already exists for this email address.", "AUTH_USER_EXISTS", 409);
  }

  const now = new Date().toISOString();
  const record: UserRecord = {
    id: randomUUID(),
    email,
    displayName: input.displayName,
    locale: "en",
    roles: [],
    accountKind: "staff",
    staffTier: "admin",
    emailVerifiedAt: now,
    mustChangePassword: input.mustChangePassword,
    createdAt: now,
    updatedAt: now,
    passwordUpdatedAt: now,
    passwordHash: await hash(input.temporaryPassword, PASSWORD_SALT_ROUNDS),
  };

  try {
    await repository.createUser(record);
  } catch (error) {
    if ((error as { code?: string } | null)?.code === "23505") {
      throw new AuthError("A user already exists for this email address.", "AUTH_USER_EXISTS", 409);
    }
    throw error;
  }

  return sanitizeUser(record);
}

/**
 * Revokes every live session of a staff account and records the change. Each staff-management
 * mutation calls it, so a revoked or re-scoped admin stops being usable immediately rather than
 * lingering for the access-token TTL (spec §6.3, D9).
 */
async function revokeSessionsForScopeChange(
  userId: string,
  actorId: string,
  details?: Record<string, unknown>,
): Promise<void> {
  const repository = getAuthRepository();
  const now = new Date().toISOString();
  await repository.revokeAllSessionsByUserId(userId, now, "admin_revoke");

  await recordAdminAudit("staff_scopes_changed", {
    userId,
    metadata: { actorId, ...details },
  });
}

async function assertMutableStaffTarget(userId: string): Promise<UserProfile> {
  const user = await getAuthRepository().getUserById(userId);
  if (!user) {
    throw new AuthError("Target user was not found.", "AUTH_USER_NOT_FOUND", 404);
  }
  if (user.accountKind !== "staff") {
    throw new AuthError("Scopes can only be assigned to staff accounts.", "AUTH_FORBIDDEN", 403);
  }
  if (user.staffTier === "owner") {
    throw new AuthError("Owner scopes cannot be modified.", "AUTH_FORBIDDEN", 403);
  }
  if (user.deactivatedAt) {
    throw new AuthError("Cannot modify scopes on a deactivated staff account.", "AUTH_FORBIDDEN", 403);
  }
  return user;
}

/**
 * The owner's staff-management surface (spec §6.4). Each operation demands a fresh owner second
 * factor and revokes the target's sessions, so a change bites immediately (§6.3, D9).
 */
export async function inviteStaffAccount(
  actor: AccessClaims,
  input: {
    email: string;
    displayName: string;
    temporaryPassword: string;
    freshTotp: string;
    scopes?: StaffScope[];
  },
): Promise<UserProfile & { scopes: StaffScope[] }> {
  if (!isOwner(actor)) {
    throw new AuthError("Owner privileges are required.", "AUTH_FORBIDDEN", 403);
  }

  const parsed = parseSchema(inviteStaffSchema, input);

  if (await getUserByEmail(parsed.email, "staff")) {
    throw new AuthError("A user already exists for this email address.", "AUTH_USER_EXISTS", 409);
  }

  await assertOwnerSecondFactor(actor.sub, { code: parsed.freshTotp });

  const account = await createStaffAccount({
    email: parsed.email,
    displayName: parsed.displayName,
    temporaryPassword: parsed.temporaryPassword,
    mustChangePassword: true,
  });

  const initialScopes = input.scopes ? Array.from(new Set(input.scopes)) : [];
  const scopeRepo = getStaffScopeRepository();
  if (initialScopes.length > 0) {
    await scopeRepo.replaceScopes(account.id, initialScopes, actor.sub);
  }

  const persistedScopes =
    initialScopes.length > 0
      ? (await scopeRepo.listScopesByUserId(account.id)).map((grant) => grant.scope)
      : [];

  await recordAdminAudit("staff_invited", {
    userId: account.id,
    metadata: { actorId: actor.sub, scopes: persistedScopes },
  });

  return { ...account, scopes: persistedScopes };
}

export async function grantStaffScope(
  actor: AccessClaims,
  input: { userId: string; scope: StaffScope; freshTotp: string },
): Promise<StaffScope[]> {
  if (!isOwner(actor)) {
    throw new AuthError("Owner privileges are required.", "AUTH_FORBIDDEN", 403);
  }
  await assertMutableStaffTarget(input.userId);
  await assertOwnerSecondFactor(actor.sub, { code: input.freshTotp });

  const scopeRepo = getStaffScopeRepository();
  await scopeRepo.grantScope({
    userId: input.userId,
    scope: input.scope,
    grantedBy: actor.sub,
  });

  await revokeSessionsForScopeChange(input.userId, actor.sub, {
    action: "grant",
    scope: input.scope,
  });

  return (await scopeRepo.listScopesByUserId(input.userId)).map((grant) => grant.scope);
}

export async function revokeStaffScope(
  actor: AccessClaims,
  input: { userId: string; scope: StaffScope; freshTotp: string },
): Promise<StaffScope[]> {
  if (!isOwner(actor)) {
    throw new AuthError("Owner privileges are required.", "AUTH_FORBIDDEN", 403);
  }
  await assertMutableStaffTarget(input.userId);
  await assertOwnerSecondFactor(actor.sub, { code: input.freshTotp });

  const scopeRepo = getStaffScopeRepository();
  await scopeRepo.revokeScope(input.userId, input.scope);
  await revokeSessionsForScopeChange(input.userId, actor.sub, {
    action: "revoke",
    scope: input.scope,
  });

  return (await scopeRepo.listScopesByUserId(input.userId)).map((grant) => grant.scope);
}

export async function replaceStaffScopes(
  actor: AccessClaims,
  input: { userId: string; scopes: StaffScope[]; freshTotp: string },
): Promise<StaffScope[]> {
  if (!isOwner(actor)) {
    throw new AuthError("Owner privileges are required.", "AUTH_FORBIDDEN", 403);
  }
  await assertMutableStaffTarget(input.userId);
  await assertOwnerSecondFactor(actor.sub, { code: input.freshTotp });

  const uniqueScopes = Array.from(new Set(input.scopes));
  const scopeRepo = getStaffScopeRepository();
  await scopeRepo.replaceScopes(input.userId, uniqueScopes, actor.sub);
  await revokeSessionsForScopeChange(input.userId, actor.sub, {
    action: "replace",
    scopes: uniqueScopes,
  });

  return (await scopeRepo.listScopesByUserId(input.userId)).map((grant) => grant.scope);
}

/** Deactivation keeps the account so its audit trail survives (spec §6.4 step 4). */
export async function deactivateStaffAccount(
  actor: AccessClaims,
  input: { userId: string; freshTotp: string },
): Promise<void> {
  if (!isOwner(actor)) {
    throw new AuthError("Owner privileges are required.", "AUTH_FORBIDDEN", 403);
  }

  const parsed = parseSchema(deactivateStaffSchema, input);

  const repository = getAuthRepository();
  const user = await repository.getUserById(parsed.userId);

  if (!user) {
    throw new AuthError("Target user was not found.", "AUTH_USER_NOT_FOUND", 404);
  }

  // The owner is the only account that can reach this surface and no other path mints one, so
  // deactivating it would put staff management beyond recovery. The console already disables the
  // control; refusing it here too stops a direct call from bypassing that (§6.4).
  if (user.accountKind === "staff" && user.staffTier === "owner") {
    throw new AuthError("The owner account cannot be deactivated.", "AUTH_FORBIDDEN", 403);
  }

  await assertOwnerSecondFactor(actor.sub, { code: parsed.freshTotp });

  const now = new Date().toISOString();
  user.deactivatedAt = now;
  user.updatedAt = now;
  await repository.updateUser(user);

  await getStaffScopeRepository().replaceScopes(parsed.userId, [], actor.sub);
  await revokeSessionsForScopeChange(parsed.userId, actor.sub);
  await recordAdminAudit("staff_deactivated", {
    userId: parsed.userId,
    metadata: { actorId: actor.sub },
  });
}

/**
 * The staff directory: every staff account with its granted scopes (spec §6.4 step 2). Owner-only —
 * staff management is never delegated. The staff set is filtered from the paged whole-roster walk, so
 * a deployment larger than one page is still fully enumerated.
 */
export async function listStaffDirectory(actor: AccessClaims): Promise<StaffDirectoryEntry[]> {
  if (!isOwner(actor)) {
    throw new AuthError("Owner privileges are required.", "AUTH_FORBIDDEN", 403);
  }

  const repository = getStaffScopeRepository();
  const staff = (await listEveryMember()).filter((user) => user.accountKind === "staff");

  return Promise.all(
    staff.map(async (user) => {
      const scopes =
        user.staffTier === "owner"
          ? ownerScopeSet()
          : (await repository.listScopesByUserId(user.id)).map((grant) => grant.scope);

      return {
        id: user.id,
        email: user.email,
        displayName: user.displayName,
        staffTier: user.staffTier ?? "admin",
        scopes,
        active: user.deactivatedAt === undefined,
        mustChangePassword: user.mustChangePassword ?? false,
      };
    }),
  );
}

/**
 * Applies an owner email change. A change clears the verified stamp — the new address is unproven —
 * and re-issues a code so the gate can be re-opened (2b §6.3). An unchanged address is a no-op write.
 *
 * The target address is checked for a cross-account conflict *before* the write: without it the
 * `auth_users_email_key` unique constraint would surface the duplicate as an unmapped 500. Because
 * lookups are case-insensitive, a case-variant of another account's address is caught here too.
 */
async function applyEmailChange(user: UserRecord, email: string) {
  const changed = email !== user.email;

  if (changed) {
    const existing = await getUserByEmail(email);

    if (existing && existing.id !== user.id) {
      throw new AuthError(
        "That email address is already registered to another account.",
        "AUTH_USER_EXISTS",
        409,
      );
    }

    user.email = email;
    user.emailVerifiedAt = undefined;
  }

  user.updatedAt = new Date().toISOString();
  await getAuthRepository().updateUser(user);

  if (changed) {
    await issueAndDeliverEmailVerification(user);
  }
}

async function createUserWithRoles(
  parsed: RegisteredUser | ProvisionedUser,
  roles: UserRole[],
  options: DeviceSignInOptions & {
    /** `staff` only for a provisioned staff account (spec §3.1); a registration is always a member. */
    accountKind?: AccountKind;
    staffTier?: StaffTier;
    trustedEmail?: boolean;
  },
): Promise<AuthSessionGrant> {
  const repository = getAuthRepository();
  const kind: AccountKind = options?.accountKind ?? "member";

  if (await getUserByEmail(parsed.email, kind)) {
    throw new AuthError("A user already exists for this email address.", "AUTH_USER_EXISTS", 409);
  }

  if (parsed.phoneNumber && (await getUserByPhone(parsed.phoneNumber, kind))) {
    throw new AuthError("A user already exists for this phone number.", "AUTH_USER_EXISTS", 409);
  }

  const now = new Date().toISOString();
  const user: UserRecord = {
    id: randomUUID(),
    email: parsed.email,
    phoneNumber: parsed.phoneNumber,
    displayName: parsed.displayName,
    locale: parsed.locale,
    roles,
    accountKind: options.accountKind ?? "member",
    ...(options.staffTier ? { staffTier: options.staffTier } : {}),
    createdAt: now,
    updatedAt: now,
    passwordUpdatedAt: now,
    passwordHash: await hash(parsed.password, PASSWORD_SALT_ROUNDS),
    emailVerifiedAt: options.trustedEmail ? now : undefined,
  };

  await repository.createUser(user);

  return birthSessionFamily(user, options);
}

/**
 * Self-service registration creates a learner whose email must be verified before member access.
 */
export async function registerUser(
  input: RegistrationInput,
  options?: DeviceSignInOptions,
): Promise<AuthSessionGrant> {
  const parsed = parseSchema(registrationSchema, input);
  await assertPasswordNotBreached(parsed.password);

  return createUserWithRoles(parsed, ["learner"], { ...options });
}

/**
 * Trusted provisioning — the only creator that accepts explicit roles (spec §6.2, §6.3). Also the
 * only creator that may produce a `staff` account (`accountKind`/`staffTier`), which carries no
 * member role (spec §3.1). Not exposed on any route; used by seeds and tests.
 */
export async function provisionUser(
  input: ProvisionUserInput,
  options?: DeviceSignInOptions,
): Promise<AuthSessionGrant> {
  const parsed = parseSchema(provisionUserSchema, input);

  return createUserWithRoles(parsed, parsed.roles, {
    accountKind: parsed.accountKind,
    ...(parsed.staffTier ? { staffTier: parsed.staffTier } : {}),
    ...options,
    trustedEmail: true,
  });
}

/**
 * A valid bcrypt hash, at the production cost (`PASSWORD_SALT_ROUNDS` = 12), that no password can
 * match. `loginUser` compares against it for an unknown email so an unknown and a known account take
 * the same time; this is the "user-enumeration resistance" control
 * (`2026-12-04-security-audit-report.md` §1). It must be a *valid* 60-character digest at the same
 * cost — a malformed literal makes `bcrypt.compare` return in microseconds, leaking account
 * existence through timing. A regression test pins both properties (`auth-service.test.ts`).
 */
export const DUMMY_PASSWORD_HASH =
  "$2b$12$1TO0EHgtJffZHowGBLdceeJA89KJQb0Lc1nPszH1SgTJeadHcd.wK";

/** The portal a credential is being presented to (spec §4.1). */
export type SignInPortal = "member" | "admin" | "owner";

/**
 * The portal a credential is being presented to (spec §4.1). A staff credential at the member portal
 * and a member credential at either staff portal both collapse into the same generic failure, so no
 * portal can be used to enumerate the others.
 */
function assertPortal(portal: SignInPortal, user: UserRecord): void {
  const permitted =
    portal === "member"
      ? user.accountKind === "member"
      : portal === "owner"
        ? user.accountKind === "staff" && user.staffTier === "owner"
        : user.accountKind === "staff" && user.staffTier !== "owner";

  if (!permitted) {
    throw new AuthError("Invalid email or password.", "AUTH_INVALID_CREDENTIALS", 401);
  }
}

/**
 * Refuses a deactivated account (spec §6.4 step 4). `deactivateStaffAccount` stamps `deactivatedAt`
 * and strips scopes and live sessions, but that only ends the sessions already open — without this
 * gate a still-known password could open a brand-new family, so deactivation must *also* be enforced
 * where a credential is accepted. Applied after `assertPortal`, so a wrong-portal credential still
 * collapses into the generic failure and this can never become an account-existence oracle.
 */
function assertAccountActive(user: UserRecord): void {
  if (user.deactivatedAt) {
    throw new AuthError("This account has been deactivated.", "AUTH_ACCOUNT_DISABLED", 403);
  }
}

/**
 * The post-sign-in plan nudge: a proven member with no active plan is sent to the plan chooser
 * instead of their destination. Resolved through the composition-root port, so an unset port (or an
 * active plan) adds nothing to the result.
 */
async function resolvePlanAction(
  user: UserRecord,
  options?: DeviceSignInOptions,
): Promise<{ nextAction?: "choose_plan" }> {
  if (!options?.resolveHasActivePlan) {
    return {};
  }

  return (await options.resolveHasActivePlan(user.id)) ? {} : { nextAction: "choose_plan" };
}

/**
 * The post-password member sign-in: an unproven address is answered with the verification branch, a
 * known device is trusted straight away, and an unknown one is gated and sent a step-up code.
 * Extracted so the member branch of `loginUser` reads as one call.
 */
async function beginSignIn(user: UserRecord, options?: DeviceSignInOptions): Promise<LoginResult> {
  const known = options?.deviceHash
    ? await getAuthRepository().getDeviceByUserAndHash(user.id, options.deviceHash)
    : undefined;

  // An unproven address never reaches device gating or the plan nudge — the wall is the email
  // itself (2b §6.5). The session is still minted so the verification screen and its resend
  // endpoint have an actor to bind to; every protected route stays shut behind the session gate
  // until the code is confirmed.
  if (!user.emailVerifiedAt) {
    // The full options ride along, not just the device id: `resolveDeviceLimit` must reach
    // `createDeviceWithinLimit` or an unverified member could exceed their device cap on this — the
    // first sign-in from a new browser — and `deviceContext` is what captures the UA/IP for the
    // stored device (device-limit race).
    const grant = await birthSessionFamily(user, known ? { ...options, deviceId: known.id } : options);

    return { status: "email_unverified", ...grant };
  }

  if (known) {
    const grant = await birthSessionFamily(user, { deviceId: known.id });

    return { status: "authenticated", ...grant, ...(await resolvePlanAction(user, options)) };
  }

  // A new, unrecognised device is gated before the step-up code is sent, so a member at their cap
  // learns immediately instead of after verifying (OD4 — only *new* devices are ever gated).
  await assertDeviceCapacity(user, options);

  const stepUp = await issueLoginStepUp(user);
  return { status: "step_up_required", ...stepUp };
}

async function resolveUserByLoginIdentifier(
  identifier: { kind: "email" | "phone"; value: string },
  accountKind?: AccountKind,
) {
  if (identifier.kind === "email") {
    return getUserByEmail(identifier.value, accountKind);
  }

  const candidate = await getUserByPhone(identifier.value, accountKind);
  return candidate?.phoneVerifiedAt ? candidate : undefined;
}

export async function loginUser(
  input: LoginInput,
  options?: DeviceSignInOptions,
  portal: SignInPortal = "member",
): Promise<LoginResult> {
  const parsed = parseSchema(loginSchema, input);
  const expectedKind: AccountKind = portal === "admin" ? "staff" : "member";
  const user = await resolveUserByLoginIdentifier(parsed.identifier, expectedKind);

  if (!user) {
    await compare(parsed.password, DUMMY_PASSWORD_HASH).catch(() => false);
    throw new AuthError("Invalid email or password.", "AUTH_INVALID_CREDENTIALS", 401);
  }

  const passwordValid = await compare(parsed.password, user.passwordHash);

  if (!passwordValid) {
    throw new AuthError("Invalid email or password.", "AUTH_INVALID_CREDENTIALS", 401);
  }

  // A credential presented to the wrong portal is the same generic failure as a wrong password
  // (spec §4.1), so the member/staff split can never be used to enumerate accounts.
  assertPortal(portal, user);

  // A deactivated account is refused here, before any second-factor prompt: `mintSession` would
  // reject it too, but only after the TOTP step for a disabled admin had already been spent.
  assertAccountActive(user);

  // `assertPortal` has already rejected an owner at this portal — the owner is only ever
  // `assertPortal("owner", …)` — so every staff credential that reaches here is an admin. An admin
  // never receives an email/SMS `login_stepup` code (WP-C, C2/C3).
  if (user.accountKind === "staff") {
    return beginAdminSignIn(user, options);
  }

  return beginSignIn(user, options);
}

/** Confirms a `login_stepup` code, trusts the device, and mints the session (2d §6.5). */
export async function confirmLoginStepUp(
  stepUpToken: string,
  input: LoginStepUpConfirmInput,
  options?: DeviceSignInOptions,
): Promise<AuthSessionGrant & { status: "authenticated"; nextAction?: "choose_plan" }> {
  const parsed = parseSchema(loginStepUpConfirmSchema, input);
  const { userId } = await verifyStepUpToken(stepUpToken);
  const repository = getAuthRepository();
  const user = await repository.getUserById(userId);

  if (!user) {
    throw new AuthError("Authenticated user no longer exists.", "AUTH_UNAUTHORIZED", 401);
  }

  const record = await repository.getLatestVerificationCode(user.id, "login_stepup");
  const codeMatches = constantTimeEqualsHex(record?.codeHash ?? "", hashOpaqueToken(parsed.code));

  if (
    !record ||
    record.usedAt ||
    record.destination !== user.email ||
    !codeMatches ||
    new Date(record.expiresAt).getTime() <= Date.now()
  ) {
    throw new AuthError("The verification code is invalid or expired.", "AUTH_VERIFICATION_INVALID", 400);
  }

  record.usedAt = new Date().toISOString();
  await repository.updateVerificationCode(record);

  // The full options are forwarded, not just `deviceHash`: `resolveDeviceLimit` must reach
  // `createDeviceWithinLimit` or the atomic cap is a no-op on this — the primary new-device sign-in
  // path — and `deviceContext` is what captures the UA/IP for the stored device (device-limit race).
  const grant = await birthSessionFamily(user, options);

  return { status: "authenticated", ...grant, ...(await resolvePlanAction(user, options)) };
}

/** Re-issues and re-delivers the `login_stepup` code behind a fresh resend (`2d §6.5`). */
export async function requestLoginStepUp(stepUpToken: string): Promise<{ sent: true }> {
  const { userId } = await verifyStepUpToken(stepUpToken);
  const user = await getAuthRepository().getUserById(userId);

  if (!user) {
    throw new AuthError("Authenticated user no longer exists.", "AUTH_UNAUTHORIZED", 401);
  }

  await issueLoginStepUp(user);

  return { sent: true };
}

const LOGIN_CODE_NEUTRAL_MESSAGE =
  "If an account matches that email or mobile number, a sign-in code has been sent.";

export type LoginCodeRequestResult = {
  accepted: true;
  message: string;
  codePreview?: string;
  expiresAt?: string;
};

/**
 * Issues a passwordless 6-digit sign-in code (`login_code`, 10-min TTL) for an email or verified
 * phone number. Always returns a neutral 200 shape for unknown, staff, or deactivated accounts to
 * prevent account enumeration; `codePreview` is surfaced ONLY in non-production `log` channel mode.
 */
export async function requestLoginCode(input: LoginCodeRequestInput): Promise<LoginCodeRequestResult> {
  const parsed = parseSchema(loginCodeRequestSchema, input);
  const user = await resolveUserByLoginIdentifier(parsed.identifier);

  if (!user || user.accountKind !== "member" || user.deactivatedAt) {
    void hashOpaqueToken(generateVerificationCode());
    return {
      accepted: true,
      message: LOGIN_CODE_NEUTRAL_MESSAGE,
    };
  }

  const destination = parsed.identifier.kind === "phone" ? (user.phoneNumber ?? user.email) : user.email;
  const { code, expiresAt } = await issueVerificationCode(
    user,
    "login_code",
    destination,
    LOGIN_CODE_MAX_AGE_SECONDS,
  );
  const channels = getNotificationChannels();
  const expiresInMinutes = Math.round(LOGIN_CODE_MAX_AGE_SECONDS / 60);

  await deliverNotification(channels, {
    destination:
      parsed.identifier.kind === "phone"
        ? { phoneNumber: user.phoneNumber }
        : { email: user.email },
    subject: "Your Okkhor sign-in code",
    body: `Your Okkhor sign-in code is ${code}. It expires in ${expiresInMinutes} minutes. If you did not request this code, you can ignore this message.`,
  });

  const previewAllowed =
    process.env.NODE_ENV !== "production" && channels.some((channel) => channel.kind === "log");

  return {
    accepted: true,
    message: LOGIN_CODE_NEUTRAL_MESSAGE,
    ...(previewAllowed ? { codePreview: code, expiresAt } : {}),
  };
}

/**
 * Confirms a passwordless 6-digit `login_code`, marks it used, trusts the device, and births a
 * session family. Rejects invalid, expired, or non-member attempts with 401.
 */
export async function confirmLoginCode(
  input: LoginCodeConfirmInput,
  options?: DeviceSignInOptions,
): Promise<AuthSessionGrant & { status: "authenticated"; nextAction?: "choose_plan" }> {
  const parsed = parseSchema(loginCodeConfirmSchema, input);
  const repository = getAuthRepository();
  const user = await resolveUserByLoginIdentifier(parsed.identifier);
  const eligible = Boolean(user && user.accountKind === "member" && !user.deactivatedAt);
  const expectedDestination =
    parsed.identifier.kind === "phone" ? user?.phoneNumber : user?.email;

  const record =
    eligible && user ? await repository.getLatestVerificationCode(user.id, "login_code") : undefined;
  const codeMatches = constantTimeEqualsHex(record?.codeHash ?? "", hashOpaqueToken(parsed.code));

  if (
    !eligible ||
    !user ||
    !record ||
    record.usedAt ||
    record.destination !== expectedDestination ||
    !codeMatches ||
    new Date(record.expiresAt).getTime() <= Date.now()
  ) {
    if (user && record && !record.usedAt && (await recordLoginCodeFailure(user.id))) {
      record.usedAt = new Date().toISOString();
      await repository.updateVerificationCode(record);
    }

    throw new AuthError("The sign-in code is invalid or expired.", "AUTH_VERIFICATION_INVALID", 401);
  }

  const now = new Date().toISOString();
  record.usedAt = now;
  await repository.updateVerificationCode(record);

  if (parsed.identifier.kind === "email" && !user.emailVerifiedAt) {
    user.emailVerifiedAt = now;
    user.updatedAt = now;
    await repository.updateUser(user);
  }

  const grant = await birthSessionFamily(user, options);

  return { status: "authenticated", ...grant, ...(await resolvePlanAction(user, options)) };
}

/**
 * Confirms an admin's authenticator code and mints the session (WP-C, C11). The handle is the
 * dedicated `admin_totp` JWT, so a member step-up handle cannot be redeemed here. The matched step is
 * stored as `lastUsedStep` — a code cannot be replayed inside its window — and every outcome is
 * audited (best-effort).
 */
export async function confirmAdminTotp(
  adminToken: string,
  input: AdminTotpCodeInput,
  options?: DeviceSignInOptions,
): Promise<AuthSessionGrant & { status: "authenticated" }> {
  const parsed = parseSchema(adminTotpCodeSchema, input);
  const { userId } = await verifyAdminTotpToken(adminToken);
  const repository = getAuthRepository();
  const user = await repository.getUserById(userId);

  if (!user) {
    throw new AuthError("Authenticated user no longer exists.", "AUTH_UNAUTHORIZED", 401);
  }

  assertAccountActive(user);

  const credential = await repository.getTotpCredential(user.id);

  if (!credential?.confirmedAt) {
    throw new AuthError("Authenticator verification is not available.", "AUTH_UNAUTHORIZED", 401);
  }

  const secret = decryptTotpSecret(credential.secretCiphertext);
  const result = verifyTotpCode(secret, parsed.code);
  const step = result.valid ? result.step : undefined;
  // Monotonic rather than an equality check: the ±1 window still accepts the previous step's code
  // after a newer one is spent, so only a strictly newer step may pass (finding: replay hole).
  const replay =
    step !== undefined && credential.lastUsedStep !== undefined && step <= credential.lastUsedStep;

  if (step === undefined || replay) {
    await recordAdminAudit("totp_failure", {
      userId: user.id,
      metadata: { reason: replay ? "replay" : "mismatch" },
      ...adminAuditContext(options),
    });
    throw new AuthError("The code is invalid or expired.", "AUTH_VERIFICATION_INVALID", 400);
  }

  // The step is spent by a compare-and-set, so two concurrent requests with the same code cannot both
  // pass the check above and each mint a session; the loser is refused as a replay.
  const consumed = await getAuthRepository().consumeTotpStep(
    user.id,
    step,
    new Date().toISOString(),
  );

  if (!consumed) {
    await recordAdminAudit("totp_failure", {
      userId: user.id,
      metadata: { reason: "replay" },
      ...adminAuditContext(options),
    });
    throw new AuthError("The code is invalid or expired.", "AUTH_VERIFICATION_INVALID", 400);
  }

  await recordAdminAudit("totp_success", { userId: user.id, ...adminAuditContext(options) });

  const grant = await birthSessionFamily(user, options);

  return { status: "authenticated", ...grant };
}

/**
 * Confirms a first-time admin enrolment (WP-C, C4/C6): the pending secret is proven, stamped
 * confirmed, and the account is issued its single-use recovery codes. The codes are returned in
 * plaintext exactly once; only their hashes are stored.
 */
export async function confirmTotpEnrollment(
  adminToken: string,
  input: AdminTotpCodeInput,
  options?: DeviceSignInOptions,
): Promise<AuthSessionGrant & { status: "authenticated"; recoveryCodes: string[] }> {
  const parsed = parseSchema(adminTotpCodeSchema, input);
  const { userId } = await verifyAdminTotpToken(adminToken);
  const repository = getAuthRepository();
  const user = await repository.getUserById(userId);

  if (!user) {
    throw new AuthError("Authenticated user no longer exists.", "AUTH_UNAUTHORIZED", 401);
  }

  assertAccountActive(user);

  const credential = await repository.getTotpCredential(user.id);

  if (!credential || credential.confirmedAt) {
    throw new AuthError("Authenticator enrolment is not available.", "AUTH_UNAUTHORIZED", 401);
  }

  const secret = decryptTotpSecret(credential.secretCiphertext);
  const result = verifyTotpCode(secret, parsed.code);

  if (!result.valid) {
    await recordAdminAudit("totp_failure", {
      userId: user.id,
      metadata: { stage: "enrol" },
      ...adminAuditContext(options),
    });
    throw new AuthError("The code is invalid or expired.", "AUTH_VERIFICATION_INVALID", 400);
  }

  const now = new Date().toISOString();

  // Claim the enrolment before writing anything: only the request that flips `confirmed_at` from NULL
  // mints the recovery codes and continues to a session. The read-then-`upsertTotpCredential` this
  // replaces let two concurrent confirmations both observe a pending credential, each replace the
  // other's recovery-code batch, and both return a session. Recording the step with the claim spends
  // the enrolment code, so it cannot be replayed for an immediate sign-in or mutation.
  const claimed = await repository.claimTotpEnrollment(user.id, result.step, now);

  if (!claimed) {
    await recordAdminAudit("totp_failure", {
      userId: user.id,
      metadata: { stage: "enrol", reason: "claimed" },
      ...adminAuditContext(options),
    });
    throw new AuthError("Authenticator enrolment is not available.", "AUTH_UNAUTHORIZED", 401);
  }

  const recoveryCodes = generateRecoveryCodes(ADMIN_RECOVERY_CODE_COUNT);

  await repository.deleteRecoveryCodesByUserId(user.id);
  await repository.createRecoveryCodes(
    recoveryCodes.map((code) => ({
      id: randomUUID(),
      userId: user.id,
      codeHash: hashOpaqueToken(normalizeRecoveryCode(code)),
      createdAt: now,
    })),
  );
  await recordAdminAudit("totp_enrolled", { userId: user.id, ...adminAuditContext(options) });

  const grant = await birthSessionFamily(user, options);

  return { status: "authenticated", ...grant, recoveryCodes };
}

/**
 * Redeems a single-use recovery code when the authenticator is unavailable (WP-C, C6). The presented
 * code is normalized, hashed, and compared constant-time against the stored hashes; a match is
 * consumed so the same code cannot be used twice. Every outcome is audited.
 */
export async function confirmAdminRecovery(
  adminToken: string,
  input: AdminRecoveryCodeInput,
  options?: DeviceSignInOptions,
): Promise<AuthSessionGrant & { status: "authenticated" }> {
  const parsed = parseSchema(adminRecoveryCodeSchema, input);
  const { userId } = await verifyAdminTotpToken(adminToken);
  const repository = getAuthRepository();
  const user = await repository.getUserById(userId);

  if (!user) {
    throw new AuthError("Authenticated user no longer exists.", "AUTH_UNAUTHORIZED", 401);
  }

  assertAccountActive(user);

  const presentedHash = hashOpaqueToken(normalizeRecoveryCode(parsed.code));
  const codes = await repository.getRecoveryCodesByUserId(user.id);
  const match = codes.find(
    (code) => !code.usedAt && constantTimeEqualsHex(code.codeHash, presentedHash),
  );

  if (!match) {
    await recordAdminAudit("recovery_failure", { userId: user.id, ...adminAuditContext(options) });
    throw new AuthError("The recovery code is invalid.", "AUTH_VERIFICATION_INVALID", 400);
  }

  const now = new Date().toISOString();
  const consumed = await repository.consumeRecoveryCode(match.id, now);

  if (!consumed) {
    // The row was already stamped by a concurrent request between our read and this consume
    // (single-use). Refuse the session rather than redeeming a spent code twice.
    await recordAdminAudit("recovery_failure", { userId: user.id, ...adminAuditContext(options) });
    throw new AuthError("The recovery code is invalid.", "AUTH_VERIFICATION_INVALID", 400);
  }

  await recordAdminAudit("recovery_success", { userId: user.id, ...adminAuditContext(options) });

  const grant = await birthSessionFamily(user, options);

  return { status: "authenticated", ...grant };
}

/**
 * Reads the admin authn audit trail (WP-C, C10). Admin-only; the privilege check is re-applied here
 * so it never rests solely on the route (`grantUserRole` is the model).
 */
export async function listAdminAudit(
  actor: { id: string; roles: UserRole[]; claims: AccessClaims },
  options?: { limit?: number },
): Promise<AdminAuditRecord[]> {
  if (!hasScope(actor.claims, "audit-viewer")) {
    throw new AuthError("Audit access required.", "AUTH_FORBIDDEN", 403);
  }

  return getAuthRepository().listAdminAudit(options);
}

export async function getSessionFromAccessToken(
  accessToken: string,
  options?: { allowUnverified?: boolean },
) {
  const payload = await verifyAccessToken(accessToken);
  const session = await getSessionOrThrow(payload.sessionId);

  if (session.userId !== payload.sub) {
    throw new AuthError("Session is invalid or expired.", "AUTH_UNAUTHORIZED", 401);
  }

  const user = await getAuthRepository().getUserById(payload.sub);

  if (!user) {
    throw new AuthError("Authenticated user no longer exists.", "AUTH_UNAUTHORIZED", 401);
  }

  if (user.deactivatedAt) {
    throw new AuthError("This account has been deactivated.", "AUTH_ACCOUNT_DISABLED", 403);
  }

  if (!user.emailVerifiedAt && !options?.allowUnverified) {
    throw new AuthError("Verify your email address to continue.", "AUTH_EMAIL_UNVERIFIED", 403);
  }

  return {
    user: sanitizeUser(user),
    sessionId: payload.sessionId,
    /**
     * The verified claims, so a composition root can read the audience and the granted scopes
     * without a second verification (spec §3.7, §6.5). Additive: every existing caller consumes
     * `user` or `sessionId` only.
     */
    claims: payload,
  };
}

/**
 * Grants a member role to a user through identity's public surface (see
 * `scholar-verification-slice.md` §5.1). Staff management is now scopes, not roles (spec §6.1), so
 * the grant is gated on the staff audience — the faithful translation of the retired
 * administrator-role check once `admin` is an audience rather than a role. Only the two member roles
 * are grantable: the `admin`/`super_admin` values are retired (spec §3.6), so a staff principal's
 * authority is its granted scopes, never a member role. The check is re-applied here so the privilege
 * decision never rests solely on the caller. Idempotent — adding a role the user already holds is a
 * no-op.
 */
export async function grantUserRole(
  actor: { id: string; roles: UserRole[]; claims: AccessClaims },
  userId: string,
  role: UserRole,
): Promise<UserProfile> {
  if (
    !isOwner(actor.claims) &&
    !hasScope(actor.claims, "membership-admin") &&
    !hasScope(actor.claims, "scholar-review")
  ) {
    throw new AuthError("Only authorized staff can grant member roles.", "AUTH_FORBIDDEN", 403);
  }

  const repository = getAuthRepository();
  const user = await repository.getUserById(userId);

  if (!user) {
    throw new AuthError("Target user was not found.", "AUTH_USER_NOT_FOUND", 404);
  }

  if (user.accountKind !== "member") {
    throw new AuthError("Member roles can only be granted to member accounts.", "AUTH_FORBIDDEN", 403);
  }

  const desiredRoles: UserRole[] = [role];
  const added = desiredRoles.filter((item) => !user.roles.includes(item));

  if (added.length > 0) {
    user.roles = [...user.roles, ...added];
    user.updatedAt = new Date().toISOString();
    await repository.updateUser(user);
    // Record the privilege change (best-effort, matching every other audit write). The acting admin
    // is the trail's `userId`; the affected account and the role go in metadata so a grant of a
    // member role is always attributable after the fact.
    await recordAdminAudit("role_granted", {
      userId: actor.id,
      metadata: { targetUserId: userId, role },
    });
  }

  return sanitizeUser(user);
}

/**
 * Revokes a member role from a user. Staff management is now scopes, not roles (spec §6.1), so the
 * revoke is gated on the staff audience. Only the two member roles are revocable: the
 * `admin`/`super_admin` values are retired (spec §3.6). `learner` cannot be revoked — it is the base
 * role — and a revoke that would empty the set falls back to `learner`.
 */
export async function revokeUserRole(
  actor: { id: string; roles: UserRole[]; claims: AccessClaims },
  userId: string,
  role: UserRole,
): Promise<UserProfile> {
  if (
    !isOwner(actor.claims) &&
    !hasScope(actor.claims, "membership-admin") &&
    !hasScope(actor.claims, "scholar-review")
  ) {
    throw new AuthError("Only authorized staff can revoke member roles.", "AUTH_FORBIDDEN", 403);
  }

  if (role === "learner") {
    throw new AuthError("The base learner role cannot be revoked.", "AUTH_VALIDATION_FAILED", 400);
  }

  const repository = getAuthRepository();
  const user = await repository.getUserById(userId);

  if (!user) {
    throw new AuthError("Target user was not found.", "AUTH_USER_NOT_FOUND", 404);
  }

  if (user.accountKind !== "member") {
    throw new AuthError("Member roles can only be revoked from member accounts.", "AUTH_FORBIDDEN", 403);
  }

  if (user.roles.includes(role)) {
    const removed: UserRole[] = [role];
    const remaining = user.roles.filter((item) => !removed.includes(item));
    user.roles = remaining.length > 0 ? remaining : ["learner"];
    user.updatedAt = new Date().toISOString();
    await repository.updateUser(user);
    // Symmetric with `grantUserRole`: every effective revocation is attributable to the acting admin.
    await recordAdminAudit("role_revoked", {
      userId: actor.id,
      metadata: { targetUserId: userId, role },
    });
  }

  return sanitizeUser(user);
}

/**
 * Resolves display labels for a set of user ids through identity's public surface. Used by the
 * composition root to label authors in search results; the search module never resolves names.
 */
export async function getUserProfilesByIds(ids: string[]): Promise<UserProfileLabel[]> {
  const uniqueIds = Array.from(new Set(ids));

  return getAuthRepository().listProfilesByIds(uniqueIds);
}

/**
 * Resolves the public footprint of a member through identity's public surface, or `undefined`
 * when no such member exists. Returns only the `PublicProfile` view — never the phone number or
 * password metadata — so the profile pages cannot leak sensitive fields
 * (`member-profile-slice.md` §5, §7).
 */
export async function getPublicProfile(id: string): Promise<PublicProfile | undefined> {
  const user = await getAuthRepository().getUserById(id);

  if (!user) {
    return undefined;
  }

  return {
    id: user.id,
    displayName: user.displayName,
    bio: user.bio,
    roles: user.roles,
    createdAt: user.createdAt,
  };
}

/** The page width the whole-roster walk reads. */
const MEMBER_PAGE_SIZE = 200;

/**
 * Every member, newest first, read one bounded page at a time.
 *
 * The three "all members" reads (the administrator roster, and the two broadcast recipient
 * projections) genuinely need the whole audience, but the repository only ever returns one page — so
 * this walks it, and stops when a short page proves the end. Before this, the walk did not exist and
 * the repository's hidden `LIMIT 500` silently made a broadcast reach only the 500 newest members.
 */
async function listEveryMember(): Promise<UserRecord[]> {
  const repository = getAuthRepository();
  const members: UserRecord[] = [];

  for (let offset = 0; ; offset += MEMBER_PAGE_SIZE) {
    const page = await repository.listUsersPage({ limit: MEMBER_PAGE_SIZE, offset });
    members.push(...page);

    if (page.length < MEMBER_PAGE_SIZE) {
      return members;
    }
  }
}

/**
 * The administrator roster: every member, newest first, projected to the fields an administrator
 * needs (`MemberRosterEntry`) — never the phone number, email, or password metadata. Only an
 * administrator may read it, and the check is re-applied here so the privilege decision never
 * rests solely on the caller (`grantUserRole`'s rule, `module-boundaries.md` §7).
 */
export async function listMembers(
  actor: { id: string; roles: UserRole[]; claims: AccessClaims },
): Promise<MemberRosterEntry[]> {
  if (!isStaff(actor.claims)) {
    throw new AuthError("Only staff can list members.", "AUTH_FORBIDDEN", 403);
  }

  const users = await listEveryMember();

  return users.map((user) => ({
    id: user.id,
    displayName: user.displayName,
    roles: user.roles,
    createdAt: user.createdAt,
    lastLoginAt: user.lastLoginAt,
  }));
}

/**
 * Public-safe verified scholar directory projection: queries only accounts holding the `scholar`
 * role via a bounded repository query and strips any internal `admin` badge so unauthenticated
 * visitors cannot scan all users or enumerate platform administrators.
 */
export async function listVerifiedScholars(limit = 100): Promise<PublicProfile[]> {
  const scholars = await getAuthRepository().listUsersByRole("scholar", { limit });

  return scholars.map((user) => ({
    id: user.id,
    displayName: user.displayName,
    roles: ["scholar"],
    createdAt: user.createdAt,
  }));
}

/**
 * The number of verified scholars — the public landing's live "Verified Scholars" count. A
 * `COUNT(*)` over the `scholar` role; it exposes no member data.
 */
export async function countVerifiedScholars(): Promise<number> {
  return getAuthRepository().countUsersByRole("scholar");
}

/**
 * How long a refresh token that was *just* superseded by a rotation keeps working. A browser fires
 * several requests at once (RSC prefetches, islands hydrating, sibling tabs) that can all present the
 * same refresh cookie; within the window a concurrent refresh is treated as a benign retry that mints
 * a successor in the same family instead of 401ing.
 */
export const REFRESH_ROTATION_GRACE_MS = 15_000;

/** How many successors one parent may spawn inside the grace window before its family is revoked. */
export const MAX_GRACE_FORKS = 5;

export async function refreshUserSession(
  refreshToken: string,
  options?: { deviceHash?: string },
): Promise<AuthSuccess> {
  const payload = await verifyRefreshToken(refreshToken);
  const repository = getAuthRepository();
  const session = await repository.getSessionById(payload.sessionId);

  // Unknown / forged session id: 401 with no family action.
  if (!session || session.userId !== payload.sub) {
    throw new AuthError("Refresh token is invalid.", "AUTH_TOKEN_INVALID", 401);
  }

  // Refresh→device binding (D-12): a bound token is useless without its device cookie.
  if (session.deviceId) {
    const device = await repository.getDeviceById(session.deviceId);

    if (!device || device.deviceHash !== options?.deviceHash) {
      throw new AuthError("Refresh token is invalid.", "AUTH_TOKEN_INVALID", 401);
    }
  }

  if (!constantTimeEqualsHex(session.refreshTokenHash, hashOpaqueToken(refreshToken))) {
    console.warn(`[security] refresh_hash_mismatch session=${session.id}`);
    throw new AuthError("Refresh token is invalid.", "AUTH_TOKEN_INVALID", 401);
  }

  const user = await repository.getUserById(session.userId);

  if (!user || new Date(session.expiresAt).getTime() <= Date.now()) {
    throw new AuthError("Refresh token is invalid.", "AUTH_TOKEN_INVALID", 401);
  }

  if (user.deactivatedAt) {
    throw new AuthError("This account has been deactivated.", "AUTH_ACCOUNT_DISABLED", 403);
  }

  // Dead row (logout / password change / cap / theft): never grace-eligible (D-10).
  if (session.revokedAt) {
    console.warn(`[security] refresh_reuse_on_revoked session=${session.id}`);
    throw new AuthError("Refresh token is invalid.", "AUTH_TOKEN_INVALID", 401);
  }

  if (session.rotatedAt) {
    const withinGrace = Date.now() - new Date(session.rotatedAt).getTime() <= REFRESH_ROTATION_GRACE_MS;
    const forks = (await repository.listSessionsByUserId(session.userId)).filter(
      (row) => row.parentSessionId === session.id,
    ).length;

    if (withinGrace && forks < MAX_GRACE_FORKS) {
      return mintSession(user, {
        familyId: session.familyId,
        parentSessionId: session.id,
        deviceId: session.deviceId,
      });
    }

    await repository.revokeSessionsByFamilyId(session.familyId, "family_reuse");
    console.warn(`[security] refresh_reuse_detected session=${session.id} family=${session.familyId}`);
    throw new AuthError("Refresh token is invalid.", "AUTH_TOKEN_INVALID", 401);
  }

  const rotated = await repository.rotateSession({
    ...session,
    rotatedAt: new Date().toISOString(),
    lastSeenAt: new Date().toISOString(),
  });

  if (!rotated) {
    // Lost the compare-and-set race: the winner just rotated (within grace) or a revocation landed.
    const fresh = await repository.getSessionById(session.id);

    if (!fresh || fresh.revokedAt) {
      throw new AuthError("Refresh token is invalid.", "AUTH_TOKEN_INVALID", 401);
    }

    if (fresh.rotatedAt) {
      const withinGrace = Date.now() - new Date(fresh.rotatedAt).getTime() <= REFRESH_ROTATION_GRACE_MS;
      const forks = (await repository.listSessionsByUserId(session.userId)).filter(
        (row) => row.parentSessionId === session.id,
      ).length;

      if (!withinGrace || forks >= MAX_GRACE_FORKS) {
        await repository.revokeSessionsByFamilyId(session.familyId, "family_reuse");
        console.warn(`[security] refresh_reuse_detected session=${session.id} family=${session.familyId}`);
        throw new AuthError("Refresh token is invalid.", "AUTH_TOKEN_INVALID", 401);
      }
    }
  }

  return mintSession(user, {
    familyId: session.familyId,
    parentSessionId: session.id,
    deviceId: session.deviceId,
  });
}

export async function logoutUser(refreshToken?: string) {
  if (!refreshToken) {
    return;
  }

  const payload = await verifyRefreshToken(refreshToken).catch((error) => {
    if (error instanceof AuthError && error.code === "AUTH_TOKEN_INVALID") return undefined;
    throw error;
  });
  if (!payload) return;

  const repository = getAuthRepository();
  const session = await repository.getSessionById(payload.sessionId);

  if (session) {
    await repository.revokeSessionsByFamilyId(session.familyId, "logout");
  }
}

/**
 * Re-issues and re-delivers the acting member's email-verification code (2b §6.3). A no-op once the
 * email is already proven, so a double-submit cannot re-open a closed gate.
 */
export async function requestEmailVerification(actor: { id: string }): Promise<{ sent: true }> {
  const repository = getAuthRepository();
  const user = await repository.getUserById(actor.id);

  if (!user) {
    throw new AuthError("Authenticated user no longer exists.", "AUTH_UNAUTHORIZED", 401);
  }

  if (!user.emailVerifiedAt) {
    await issueAndDeliverEmailVerification(user);
  }

  return { sent: true };
}

/**
 * Redeems the acting member's latest `email_verify` code and clears the gate (2b §6.3). The code is
 * single-use, time-boxed, and bound to the destination it was sent to, so a code issued for a former
 * address cannot be redeemed. On success the email is stamped verified and a fresh session — whose
 * access token carries `emailVerified: true` — is minted.
 */
export async function verifyEmail(
  actor: { id: string; sessionId: string },
  input: EmailVerificationConfirmInput,
): Promise<AuthSuccess> {
  const parsed = parseSchema(emailVerificationConfirmSchema, input);
  const repository = getAuthRepository();
  const user = await repository.getUserById(actor.id);

  if (!user) {
    throw new AuthError("Authenticated user no longer exists.", "AUTH_UNAUTHORIZED", 401);
  }

  const record = await repository.getLatestVerificationCode(user.id, "email_verify");
  const codeMatches = constantTimeEqualsHex(record?.codeHash ?? "", hashOpaqueToken(parsed.code));

  if (
    !record ||
    record.usedAt ||
    record.destination !== user.email ||
    !codeMatches ||
    new Date(record.expiresAt).getTime() <= Date.now()
  ) {
    throw new AuthError("The verification code is invalid or expired.", "AUTH_VERIFICATION_INVALID", 400);
  }

  const now = new Date().toISOString();
  record.usedAt = now;
  user.emailVerifiedAt = now;
  user.updatedAt = now;

  await repository.updateVerificationCode(record);
  await repository.updateUser(user);

  const caller = await repository.getSessionById(actor.sessionId);
  const now2 = new Date().toISOString();

  if (caller && !caller.rotatedAt && !caller.revokedAt) {
    await repository.rotateSession({ ...caller, rotatedAt: now2, lastSeenAt: now2 });
  }

  return mintSession(user, {
    familyId: caller?.familyId ?? randomUUID(),
    parentSessionId: caller?.id,
    deviceId: caller?.deviceId,
  });
}

/**
 * Sets or changes the acting member's own mobile number and delivers a fresh `phone_verify` code
 * (2c §6.2). A change clears the verified stamp — the new number is unproven — while an unchanged
 * number that is already proven is a no-op, so a double-submit cannot re-open a closed stamp.
 */
export async function requestPhoneVerification(
  actor: { id: string },
  input: PhoneEnrollmentInput,
): Promise<UserProfile> {
  const parsed = parseSchema(phoneEnrollmentSchema, input);
  const repository = getAuthRepository();
  const user = await repository.getUserById(actor.id);

  if (!user) {
    throw new AuthError("Authenticated user no longer exists.", "AUTH_UNAUTHORIZED", 401);
  }

  const existing = await getUserByPhone(parsed.phoneNumber);

  if (existing && existing.id !== user.id) {
    throw new AuthError("That mobile number is already in use.", "AUTH_USER_EXISTS", 409);
  }

  const changed = parsed.phoneNumber !== user.phoneNumber;

  if (changed) {
    user.phoneNumber = parsed.phoneNumber;
    user.phoneVerifiedAt = undefined;
    user.updatedAt = new Date().toISOString();
    await repository.updateUser(user);
  }

  if (changed || !user.phoneVerifiedAt) {
    await issueAndDeliverPhoneVerification(user, parsed.phoneNumber);
  }

  return sanitizeUser(user);
}

/**
 * Redeems the acting member's latest `phone_verify` code and stamps `phoneVerifiedAt` (2c §6.2). The
 * code is single-use, time-boxed, and bound to the number it was issued for, so a code issued for a
 * former number cannot be redeemed after a change. No session is minted (D-6): the phone is not an
 * auth factor and gates nothing.
 */
export async function verifyPhone(
  actor: { id: string },
  input: PhoneVerificationConfirmInput,
): Promise<UserProfile> {
  const parsed = parseSchema(phoneVerificationConfirmSchema, input);
  const repository = getAuthRepository();
  const user = await repository.getUserById(actor.id);

  if (!user) {
    throw new AuthError("Authenticated user no longer exists.", "AUTH_UNAUTHORIZED", 401);
  }

  const record = await repository.getLatestVerificationCode(user.id, "phone_verify");
  const codeMatches = constantTimeEqualsHex(record?.codeHash ?? "", hashOpaqueToken(parsed.code));

  if (
    !record ||
    record.usedAt ||
    record.destination !== user.phoneNumber ||
    !codeMatches ||
    new Date(record.expiresAt).getTime() <= Date.now()
  ) {
    throw new AuthError("The verification code is invalid or expired.", "AUTH_VERIFICATION_INVALID", 400);
  }

  const now = new Date().toISOString();
  record.usedAt = now;
  user.phoneVerifiedAt = now;
  user.updatedAt = now;

  await repository.updateVerificationCode(record);
  await repository.updateUser(user);

  return sanitizeUser(user);
}

/** Clears the acting member's own mobile number and its verified stamp (2c §6.3, D-7). */
export async function removePhoneNumber(actor: { id: string }): Promise<UserProfile> {
  const repository = getAuthRepository();
  const user = await repository.getUserById(actor.id);

  if (!user) {
    throw new AuthError("Authenticated user no longer exists.", "AUTH_UNAUTHORIZED", 401);
  }

  user.phoneNumber = undefined;
  user.phoneVerifiedAt = undefined;
  user.updatedAt = new Date().toISOString();
  await repository.updateUser(user);

  return sanitizeUser(user);
}

const PASSWORD_RESET_NEUTRAL_MESSAGE = "If the account exists, a reset instruction has been issued.";

/**
 * The neutral reset-request response. `resetTokenPreview`/`expiresAt` are present only under the
 * dev/test `log` channel outside production; they are absent for real deliveries and in production
 * (`password-reset-delivery-slice.md` §6).
 */
export type PasswordResetRequestResult = {
  accepted: true;
  message: string;
  resetTokenPreview?: string;
  expiresAt?: string;
};

/**
 * Issues a password-reset code and delivers it through the configured channels. The response is
 * identical whether the account exists, the delivery failed, or the send succeeded, so it cannot
 * be used to test account existence (`password-reset-delivery-slice.md` §7). The code itself is
 * returned only under the dev/test `log` channel outside production (§6).
 */
export async function requestPasswordReset(input: PasswordResetRequestInput): Promise<PasswordResetRequestResult> {
  const parsed = parseSchema(passwordResetRequestSchema, input);
  const user = await getUserByEmail(parsed.email);

  if (!user) {
    // Uniform-timing equaliser (reset-request timing). The login flow burns a real bcrypt compare
    // against `DUMMY_PASSWORD_HASH` for an unknown account so both outcomes cost the same; the reset
    // request has no password to verify, so the comparable cost here is the code the known branch
    // generates and hashes before it writes. We run exactly that work and throw the result away — no
    // code is persisted and no message is sent for an account that does not exist — so the response
    // time no longer separates a known address from an unknown one.
    void hashOpaqueToken(generateVerificationCode());

    return {
      accepted: true,
      message: PASSWORD_RESET_NEUTRAL_MESSAGE,
    };
  }

  const requestedAt = new Date().toISOString();
  const { code, expiresAt } = await issueVerificationCode(
    user,
    "password_reset",
    user.email,
    PASSWORD_RESET_MAX_AGE_SECONDS,
    // The deciding instant is carried in the event, so the handler's dedupe key is stable across a
    // relay retry (`transactional-outbox-design.md` §5, D4).
    {
      type: "security.reset_requested",
      payload: { userId: user.id, requestedAt },
      dedupeKey: `security_reset_requested:${user.id}:${requestedAt}`,
    },
  );

  const channels = getNotificationChannels();
  const expiresInMinutes = Math.round(PASSWORD_RESET_MAX_AGE_SECONDS / 60);
  // SMS goes only to a *verified* phone (`password-reset-delivery-slice.md` §4, §7): an unverified
  // number may belong to someone else, and the confirm step needs only the code, so delivering it
  // there would hand a stranger a working reset token. Mirrors `issueLoginStepUp`.
  const verifiedPhone = user.phoneVerifiedAt ? user.phoneNumber : undefined;

  await deliverNotification(channels, {
    destination: { email: user.email, phoneNumber: verifiedPhone },
    subject: "Your Okkhor password reset code",
    body: `Your Okkhor password reset code is ${code}. It expires in ${expiresInMinutes} minutes. If you did not request a reset, you can ignore this message.`,
  });

  const previewAllowed = process.env.NODE_ENV !== "production" && channels.some((channel) => channel.kind === "log");

  return {
    accepted: true,
    message: PASSWORD_RESET_NEUTRAL_MESSAGE,
    ...(previewAllowed ? { resetTokenPreview: code, expiresAt } : {}),
  };
}

/**
 * Confirms a reset code for the account the member names by email, then applies the reset as one
 * unit of work (`WP-C`).
 *
 * The confirm is session-less, so the account is resolved from the submitted `email` first and the
 * code is matched only against *that* account's newest `password_reset` code. Before this, the code
 * was looked up by hash alone (`getVerificationCodeByHash`), so a submitted code could match any
 * account's code — the cross-account collision this closes. Repeated misses against one account burn
 * its active code (`recordPasswordResetFailure`), so the 6-digit space cannot be ground inside the
 * code's validity, and only one code is ever active per account (enforced by a partial unique index,
 * `20261211130000_auth_verification_code_invariant.sql`).
 */
export type PasswordResetConfirmOutcome =
  | { status: "reset" }
  | {
      status: "authenticated";
      tokens: AuthSuccess["tokens"];
      user: UserProfile;
      deviceToken?: string;
      nextAction?: "choose_plan";
    };

export async function confirmPasswordReset(input: PasswordResetConfirmInput): Promise<void>;
export async function confirmPasswordReset(
  input: PasswordResetConfirmInput,
  options: {
    mintSession: true;
    deviceContext?: DeviceSignInOptions["deviceContext"];
    resolveDeviceLimit?: DeviceSignInOptions["resolveDeviceLimit"];
    resolveHasActivePlan?: (userId: string) => Promise<boolean>;
  },
): Promise<PasswordResetConfirmOutcome>;
export async function confirmPasswordReset(
  input: PasswordResetConfirmInput,
  options?: {
    mintSession?: boolean;
    deviceContext?: DeviceSignInOptions["deviceContext"];
    resolveDeviceLimit?: DeviceSignInOptions["resolveDeviceLimit"];
    resolveHasActivePlan?: (userId: string) => Promise<boolean>;
  },
): Promise<PasswordResetConfirmOutcome | void> {
  const parsed = parseSchema(passwordResetConfirmSchema, input);
  await assertPasswordNotBreached(parsed.newPassword);
  const repository = getAuthRepository();
  const user = await repository.getUserByEmail(parsed.email);
  // Scoped to the named account's latest code; the compare is still constant-time, and an unknown
  // account yields no record so it can never match (the two failures are one response).
  const record = user ? await repository.getLatestVerificationCode(user.id, "password_reset") : undefined;
  const codeMatches = constantTimeEqualsHex(record?.codeHash ?? "", hashOpaqueToken(parsed.token));

  if (
    !user ||
    !record ||
    record.usedAt ||
    record.destination !== user.email ||
    !codeMatches ||
    new Date(record.expiresAt).getTime() <= Date.now()
  ) {
    // Per-account burn-down: once enough misses accumulate, spend the active code so the member must
    // request a fresh one. Keyed by the account, so it cannot be evaded by rotating the client IP.
    if (user && record && !record.usedAt && (await recordPasswordResetFailure(user.id))) {
      record.usedAt = new Date().toISOString();
      await repository.updateVerificationCode(record);
    }

    throw new AuthError("Password reset code is invalid or expired.", "AUTH_RESET_INVALID", 400);
  }

  const now = new Date().toISOString();

  // The password write, the spent code, the session revocation, and the device wipe commit as one
  // unit of work: a crash between the individual writes would otherwise leave the account partially
  // reset — the new password live with an old session able to refresh, or the code spent with the
  // password unchanged (`WP-C`).
  await repository.applyPasswordReset({
    userId: user.id,
    passwordHash: await hash(parsed.newPassword, PASSWORD_SALT_ROUNDS),
    passwordUpdatedAt: now,
    resetCodeId: record.id,
    resetCodeUsedAt: now,
    revokeReason: "password_reset",
  });

  // The member just proved email ownership with the reset code. When called from the HTTP confirm
  // route, trust the current browser device and mint a fresh member session so they aren't forced
  // to log in again and complete a second email step-up challenge. Staff accounts still sign in
  // through their dedicated TOTP portal.
  if (
    options?.mintSession &&
    user.accountKind !== "staff" &&
    user.staffTier === undefined &&
    !user.deactivatedAt
  ) {
    const updatedUser: UserRecord = {
      ...user,
      passwordUpdatedAt: now,
      emailVerifiedAt: user.emailVerifiedAt ?? now,
      mustChangePassword: false,
      updatedAt: now,
    };
    const grant = await birthSessionFamily(updatedUser, {
      deviceContext: options.deviceContext,
      resolveDeviceLimit: options.resolveDeviceLimit,
    });
    const hasActivePlan = options.resolveHasActivePlan
      ? await options.resolveHasActivePlan(updatedUser.id)
      : true;

    return {
      status: "authenticated",
      tokens: grant.tokens,
      user: grant.user,
      ...(grant.deviceToken ? { deviceToken: grant.deviceToken } : {}),
      ...(hasActivePlan ? {} : { nextAction: "choose_plan" as const }),
    };
  }

  return options?.mintSession ? { status: "reset" } : undefined;
}

/**
 * Sets or clears the acting member's own email through identity's public surface. The caller
 * resolves the actor from the session, and this use case re-reads the user so the edit is always
 * scoped to the caller's own record (`password-reset-delivery-slice.md` §6, §7). An empty value
 * clears the field.
 */
export async function setEmail(actor: { id: string }, input: ProfileEmailUpdateInput): Promise<UserProfile> {
  const parsed = parseSchema(profileEmailUpdateSchema, input);
  const repository = getAuthRepository();
  const user = await repository.getUserById(actor.id);

  if (!user) {
    throw new AuthError("Authenticated user no longer exists.", "AUTH_UNAUTHORIZED", 401);
  }

  if (parsed.email === undefined) {
    throw new AuthError("An email address is required.", "AUTH_VALIDATION_FAILED", 400);
  }

  await applyEmailChange(user, parsed.email);

  return sanitizeUser(user);
}

/**
 * The owner-only profile edit behind `PATCH /api/auth/profile` (`settings-slice.md` §6): applies a
 * display name and/or an email in one repository write. Because an empty email clears the field
 * while an omitted one leaves it untouched, the presence of the key — not its value — decides
 * whether the email is written.
 */
export async function updateProfile(actor: { id: string }, input: ProfileUpdateInput): Promise<UserProfile> {
  const parsed = parseSchema(profileUpdateSchema, input);
  const repository = getAuthRepository();
  const user = await repository.getUserById(actor.id);

  if (!user) {
    throw new AuthError("Authenticated user no longer exists.", "AUTH_UNAUTHORIZED", 401);
  }

  if (parsed.displayName !== undefined) {
    user.displayName = parsed.displayName;
  }

  if (parsed.bio !== undefined) {
    // An empty bio clears the field (the key, not the value, decides whether it is written).
    user.bio = parsed.bio.length > 0 ? parsed.bio : undefined;
  }

  if (Object.prototype.hasOwnProperty.call(parsed, "email")) {
    if (parsed.email === undefined) {
      throw new AuthError("An email address is required.", "AUTH_VALIDATION_FAILED", 400);
    }

    await applyEmailChange(user, parsed.email);

    return sanitizeUser(user);
  }

  user.updatedAt = new Date().toISOString();
  await repository.updateUser(user);

  return sanitizeUser(user);
}

/**
 * Resolves a member's contact points for outbound delivery through identity's public surface, or
 * `undefined` when no such member exists. Returns **only** the two contact points — never the
 * password metadata or roles — so the composition root can pass plain delivery data to the
 * notifications module without that module reaching into identity (`notifications-slice.md` §5, §8).
 */
export async function getNotificationDestinationById(id: string): Promise<NotificationDestination | undefined> {
  const user = await getAuthRepository().getUserById(id);

  if (!user) {
    return undefined;
  }

  return { email: user.email, phoneNumber: user.phoneNumber };
}

/**
 * A broadcast recipient: the member's id and their delivery target. `destination` is the same
 * contact-point pair `getNotificationDestinationById` returns and is never persisted
 * (`broadcast-center-slice.md` §5, §8).
 */
export type BroadcastRecipient = {
  id: string;
  destination: NotificationDestination;
};

function toBroadcastRecipient(user: UserRecord): BroadcastRecipient {
  return { id: user.id, destination: { email: user.email, phoneNumber: user.phoneNumber } };
}

/**
 * Every member's delivery target, for the composition root's broadcast fan-out. Administrator-only,
 * and the check is re-applied here so the fan-out cannot be driven by an unprivileged caller
 * (`broadcast-center-slice.md` §5, §7).
 */
export async function listMemberRecipients(
  actor: { id: string; roles: UserRole[]; claims: AccessClaims },
): Promise<BroadcastRecipient[]> {
  if (!hasScope(actor.claims, "communications")) {
    throw new AuthError("Communications access required.", "AUTH_FORBIDDEN", 403);
  }

  const users = await listEveryMember();

  return users.map(toBroadcastRecipient);
}

/**
 * Every member holding the `scholar` role, for the composition root's scholar-segment fan-out.
 * Administrator-only, re-checked here (`broadcast-center-slice.md` §5, §7).
 */
export async function listScholarRecipients(
  actor: { id: string; roles: UserRole[]; claims: AccessClaims },
): Promise<BroadcastRecipient[]> {
  if (!hasScope(actor.claims, "communications")) {
    throw new AuthError("Communications access required.", "AUTH_FORBIDDEN", 403);
  }

  const users = await listEveryMember();

  return users.filter((user) => user.roles.includes("scholar")).map(toBroadcastRecipient);
}

/**
 * The owner's own active sessions, newest first. A session is active when it is neither revoked nor
 * expired. `currentSessionId` (from the caller's access token) marks the session the owner is using
 * now. Returns only the `ActiveSessionSummary` view — never the refresh-token hash
 * (`security-settings-slice.md` §5, §6.1).
 */
export async function listActiveSessions(
  actor: { id: string },
  currentSessionId: string,
): Promise<ActiveSessionSummary[]> {
  const sessions = await getAuthRepository().listSessionsByUserId(actor.id);
  const now = Date.now();

  return sessions
    .filter(
      (session) =>
        !session.revokedAt && !session.rotatedAt && new Date(session.expiresAt).getTime() > now,
    )
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .map((session) => ({
      id: session.id,
      createdAt: session.createdAt,
      expiresAt: session.expiresAt,
      lastSeenAt: session.lastSeenAt,
      isCurrent: session.id === currentSessionId,
    }));
}

/** Maps a session's end state to the history vocabulary. A revoked session is a sign-out only when
 *  the member (or a device revoke) initiated it; a cap eviction or reuse is reported as `revoked`. */
function loginOutcomeOf(session: AuthSessionRecord, now: number): LoginActivityOutcome {
  if (session.revokedAt) {
    return session.revokeReason === "logout" || session.revokeReason === "device_revoke"
      ? "signed_out"
      : "revoked";
  }

  if (new Date(session.expiresAt).getTime() <= now) {
    return "expired";
  }

  return "active";
}

/**
 * The member's session history, newest first, bounded by `limit` (`§4.4`). Derived from
 * `auth_sessions` alone — created instant, the device it was born on, and the outcome — so no audit
 * table is needed for Phase 1. The route joins device names; this stays free of device policy.
 */
export async function listSessionHistory(
  actor: { id: string },
  limit = 20,
): Promise<LoginActivitySummary[]> {
  const now = Date.now();

  return (await getAuthRepository().listSessionsByUserId(actor.id))
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, Math.max(limit, 0))
    .map((session) => ({
      id: session.id,
      createdAt: session.createdAt,
      deviceId: session.deviceId,
      lastSeenAt: session.lastSeenAt,
      outcome: loginOutcomeOf(session, now),
    }));
}

/**
 * Revokes one of the caller's **own** sessions (`security-settings-slice.md` §6.2). A session that is
 * unknown or belongs to someone else both raise `AUTH_SESSION_NOT_FOUND` (404), so the endpoint
 * reveals nothing about other members' sessions.
 */
export async function revokeSession(
  actor: { id: string },
  sessionId: string,
): Promise<{ id: string; revokedAt: string }> {
  const repository = getAuthRepository();
  const session = await repository.getSessionById(sessionId);

  if (!session || session.userId !== actor.id) {
    throw new AuthError("Session not found.", "AUTH_SESSION_NOT_FOUND", 404);
  }

  // Revoke the whole family, not the single row: refresh rotation leaves rotated ancestors in the
  // same family, so every other revocation path (`logoutUser`, `changePassword`, reset) revokes by
  // family. Revoking one row would let a "signed-out" device be resurrected through a sibling row.
  await repository.revokeSessionsByFamilyId(session.familyId, "device_revoke");

  if (session.deviceId) {
    await repository.deleteDevice(session.deviceId);
  }

  return { id: session.id, revokedAt: new Date().toISOString() };
}

/**
 * Changes the caller's password (`security-settings-slice.md` §6.3). The current password must match
 * or the change is refused with `AUTH_PASSWORD_MISMATCH` (400) and nothing is written. On success,
 * every **other** session is revoked while the caller's current session keeps working — a password
 * change invalidates other devices without ejecting the person who just changed it.
 */
export async function changePassword(
  actor: { id: string },
  currentSessionId: string,
  input: PasswordChangeInput,
): Promise<{ changed: true }> {
  const parsed = parseSchema(passwordChangeSchema, input);
  await assertPasswordNotBreached(parsed.newPassword);
  const repository = getAuthRepository();
  const user = await repository.getUserById(actor.id);

  if (!user) {
    throw new AuthError("Authenticated user no longer exists.", "AUTH_UNAUTHORIZED", 401);
  }

  if (!(await compare(parsed.currentPassword, user.passwordHash))) {
    throw new AuthError("Your current password is incorrect.", "AUTH_PASSWORD_MISMATCH", 400);
  }

  const now = new Date().toISOString();
  user.passwordHash = await hash(parsed.newPassword, PASSWORD_SALT_ROUNDS);
  user.passwordUpdatedAt = now;
  user.mustChangePassword = false;
  user.updatedAt = now;
  // The deciding instant is carried in the event, so the handler's dedupe key is stable across a
  // relay retry (`transactional-outbox-design.md` §5, D4).
  await repository.updateUser(user, {
    type: "security.password_changed",
    payload: { userId: user.id, changedAt: now },
    dedupeKey: `security_password_changed:${user.id}:${now}`,
  });

  const sessions = await repository.listSessionsByUserId(user.id);
  const current = sessions.find((session) => session.id === currentSessionId);

  for (const familyId of new Set(sessions.map((session) => session.familyId))) {
    if (familyId !== current?.familyId) {
      await repository.revokeSessionsByFamilyId(familyId, "password_change");
    }
  }

  await repository.deleteDevicesByUserId(user.id, current?.deviceId);

  return { changed: true };
}
