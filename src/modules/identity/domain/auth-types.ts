import type { VerificationCodePurpose } from "@/src/modules/identity/domain/auth-codes";
import type { DeviceType } from "@/src/modules/identity/domain/device-classification";
import type { OutboxEventInput } from "@/src/modules/platform/domain/outbox-event";

/** The account's identity world (spec §3.1). Exactly one of the two, never both. */
export type AccountKind = "member" | "staff";

/** The internal rank of a `staff` account. `null` for every member. */
export type StaffTier = "owner" | "admin";

/**
 * The member role vocabulary (spec §3.6). A role is a **member** concept: staff-ness is the
 * `accountKind`/`staffTier` pair on the account, never a role value.
 */
export type MemberRole = "learner" | "scholar";

/**
 * @deprecated Use `MemberRole`; the two names are the same union. The alias survives this step only
 * so the call sites that already say `UserRole` keep compiling — retiring the name is a mechanical
 * follow-up, not part of the narrowing.
 */
export type UserRole = MemberRole;

export type UserProfile = {
  id: string;
  /** The account identifier: required, unique, and proven before the platform opens (2b §6.1). */
  email: string;
  /** Optional personal contact; unique when present (`phone_number` is unique-when-present, 2b §7). */
  phoneNumber?: string;
  displayName: string;
  /** Optional member-authored public self-description shown on the profile (`WP4 §6`). */
  bio?: string;
  locale: string;
  roles: UserRole[];
  /** `member` for every public account; `staff` for the owner and admins (spec §3.1). */
  accountKind: AccountKind;
  /** Set only when `accountKind === "staff"`; `undefined` for members (spec §3.1). */
  staffTier?: StaffTier;
  /** True until an invited staff account replaces the temporary password the invite generated (§6.4 step 1). */
  mustChangePassword?: boolean;
  /** Set when the owner deactivates the account; the row survives so its audit trail does (§6.4 step 4). */
  deactivatedAt?: string;
  createdAt: string;
  updatedAt: string;
  lastLoginAt?: string;
  passwordUpdatedAt: string;
  /** Set once the email is proven; unset re-opens the gate when the email changes (2b §6.3). */
  emailVerifiedAt?: string;
  /** Reserved for sub-phase 2c (optional mobile enrollment + SMS verification). */
  phoneVerifiedAt?: string;
};

export type UserRecord = UserProfile & {
  passwordHash: string;
};

/** A minimal author label: the id and the name to show for it. */
export type UserProfileLabel = {
  id: string;
  displayName: string;
};

/** A single publicly renderable academic degree: no evidence link, no contact data (`WP4 §6`). */
export type PublicDegree = {
  degreeType: string;
  institution: string;
  year: string;
};

/** The public scholar footprint: present only when the member holds an **approved** verification. */
export type PublicScholar = {
  degrees: PublicDegree[];
};

/**
 * The public footprint of a member: the only member shape a profile page may render. It deliberately
 * excludes `email`, `phoneNumber`, `locale`, `lastLoginAt`, `updatedAt`, and `passwordUpdatedAt` so no
 * sensitive field can leak through a profile route (`member-profile-slice.md` §5, §7). WP4 adds
 * `bio` (member-authored and public by design) and `scholar` (present only when approved); `locale`
 * stays owner-only (`WP4 §6`).
 */
export type PublicProfile = {
  id: string;
  displayName: string;
  bio?: string;
  roles: UserRole[];
  createdAt: string;
  scholar?: PublicScholar;
};

/**
 * The administrator-facing roster entry: what an administrator needs to see who is on the platform
 * and nothing more. It deliberately excludes `email`, `phoneNumber`, and every password field so the
 * roster route cannot leak a member's contact points or credentials (`module-boundaries.md` §7).
 */
export type MemberRosterEntry = {
  id: string;
  displayName: string;
  roles: UserRole[];
  createdAt: string;
  lastLoginAt?: string;
};

/**
 * The owner's staff-directory entry: every staff account with its granted scopes (spec §6.4 step 2).
 * `active` and `mustChangePassword` mirror the account's own markers, so the console renders a
 * deactivated row or an unaccepted invite without a second read.
 */
export type StaffDirectoryEntry = {
  id: string;
  email: string;
  displayName: string;
  staffTier: StaffTier;
  scopes: string[];
  /** False once the owner has deactivated the account (§6.4 step 4 — the row survives). */
  active: boolean;
  /** True until the invitee replaces the temporary password the invite generated (§6.4 step 1). */
  mustChangePassword: boolean;
};

export type SessionRevokeReason =
  | "logout"
  | "password_change"
  | "password_reset"
  | "family_reuse"
  | "cap_evicted"
  | "admin_revoke"
  | "device_revoke";

/**
 * The four writes a confirmed password reset must apply together (WP-C `confirmPasswordReset`):
 * stamp the reset code spent, write the new password, revoke every session family, and clear the
 * member's devices. Committing them as separate statements leaves the account partially reset if a
 * crash lands between them — the code spent with the password unchanged, or the new password live
 * with an old session still able to refresh.
 */
export type PasswordResetCommit = {
  userId: string;
  passwordHash: string;
  passwordUpdatedAt: string;
  resetCodeId: string;
  resetCodeUsedAt: string;
  revokeReason: SessionRevokeReason;
};

export type AuthSessionRecord = {
  id: string;
  userId: string;
  familyId: string;
  /** The identity world the session was minted in. Stamped from the account kind (spec §3.5). */
  audience: AccountKind;
  parentSessionId?: string;
  deviceId?: string;
  refreshTokenHash: string;
  createdAt: string;
  lastSeenAt: string;
  expiresAt: string;
  rotatedAt?: string;
  revokedAt?: string;
  revokeReason?: SessionRevokeReason;
};

export type AuthDeviceRecord = {
  id: string;
  userId: string;
  deviceHash: string;
  createdAt: string;
  lastSeenAt: string;
  deviceType?: DeviceType;
  deviceName?: string;
  userAgent?: string;
  firstSeenAt?: string;
  lastIp?: string;
};

/**
 * A session as its owner sees it on the Security settings screen: never the refresh-token hash or the
 * user id, just when the session started, when it expires, and whether it is the one the owner is
 * currently using (`security-settings-slice.md` §5).
 */
export type ActiveSessionSummary = {
  id: string;
  createdAt: string;
  expiresAt: string;
  lastSeenAt?: string;
  isCurrent: boolean;
};

export type LoginActivityOutcome = "active" | "signed_out" | "revoked" | "expired";

/**
 * One row of the member's login/activity history (`§4.4 GET /api/account/sessions?history=1`). It is
 * a *session* view — never the refresh-token hash — with the device it was born on and how it ended.
 */
export type LoginActivitySummary = {
  id: string;
  createdAt: string;
  deviceId?: string;
  lastSeenAt?: string;
  outcome: LoginActivityOutcome;
};

/**
 * A single-use, hashed-at-rest, time-boxed verification code. One record per `(user, purpose)`: a new
 * issue marks the prior ones used, so only the latest code is redeemable (2b §6.2).
 */
export type VerificationCodeRecord = {
  id: string;
  userId: string;
  purpose: VerificationCodePurpose;
  /** Where the code was sent, so a stale code cannot be redeemed against a changed contact point. */
  destination: string;
  codeHash: string;
  createdAt: string;
  expiresAt: string;
  usedAt?: string;
};

/**
 * An administrator's authenticator enrolment and replay guard (WP-C, C5/C11). `secretCiphertext` is
 * the AES-256-GCM `iv:tag:ciphertext` blob; `confirmedAt` stays unset until the member proves a live
 * code, and `lastUsedStep` records the last TOTP step spent so a code cannot be replayed
 * (`2026-12-05-admin-signin-hardening-design.md` §5).
 */
export type TotpCredentialRecord = {
  userId: string;
  secretCiphertext: string;
  confirmedAt?: string;
  lastUsedStep?: number;
  createdAt: string;
  updatedAt: string;
};

/** A single-use recovery code, stored only as a hash; `usedAt` marks it spent (WP-C, C6). */
export type RecoveryCodeRecord = {
  id: string;
  userId: string;
  codeHash: string;
  usedAt?: string;
  createdAt: string;
};

/** The admin events the audit trail records (WP-C, C7; role changes added by the RBAC audit). */
export type AdminAuditEvent =
  | "password_ok"
  | "totp_enroll_started"
  | "totp_enrolled"
  | "totp_success"
  | "totp_failure"
  | "totp_bypass"
  | "recovery_success"
  | "recovery_failure"
  | "totp_reset"
  | "role_granted"
  | "role_revoked"
  | "staff_invited"
  | "staff_scopes_changed"
  | "staff_deactivated";

/** One row of the queryable admin authn audit trail (WP-C, C7/C10). */
export type AdminAuditRecord = {
  id: string;
  userId?: string;
  event: AdminAuditEvent;
  ip?: string;
  userAgent?: string;
  metadata: Record<string, unknown>;
  createdAt: string;
};

export type AuthTokens = {
  accessToken: string;
  refreshToken: string;
  accessExpiresAt: string;
  refreshExpiresAt: string;
};

export type AuthSuccess = {
  user: UserProfile;
  tokens: AuthTokens;
};

/**
 * The access-token claim set (spec §3.7). The audience is the security boundary: a member token can
 * never be presented to a staff route and vice versa. A member token carries the member roles; a
 * staff token carries `staffTier` and `scopes` and no roles at all (see `StaffAccessClaims`).
 */
export type MemberAccessClaims = {
  sub: string;
  sessionId: string;
  phoneNumber?: string;
  emailVerified: boolean;
  aud: "member";
  /** Member roles only. A staff principal carries none: its authority is `staffTier` + `scopes`. */
  roles: MemberRole[];
  type: "access";
};

export type StaffAccessClaims = {
  sub: string;
  sessionId: string;
  emailVerified: boolean;
  aud: "staff";
  staffTier: StaffTier;
  /** The granted scopes. The owner carries every scope in `STAFF_SCOPES` (spec §3.3). */
  scopes: string[];
  type: "access";
};

export type AccessClaims = MemberAccessClaims | StaffAccessClaims;

export type RefreshTokenClaims = {
  sub: string;
  sessionId: string;
  deviceId?: string;
  type: "refresh";
};

export type AuthStore = {
  usersById: Map<string, UserRecord>;
  usersByEmail: Map<string, string>;
  usersByPhone: Map<string, string>;
  sessionsById: Map<string, AuthSessionRecord>;
  verificationCodeById: Map<string, VerificationCodeRecord>;
  devicesById: Map<string, AuthDeviceRecord>;
  totpCredentialsByUserId: Map<string, TotpCredentialRecord>;
  recoveryCodesByUserId: Map<string, RecoveryCodeRecord[]>;
  adminAudit: AdminAuditRecord[];
};

export type AuthRepository = {
  getUserById(id: string): Promise<UserRecord | undefined>;
  getUserByEmail(email: string, accountKind?: AccountKind): Promise<UserRecord | undefined>;
  getUserByPhone(phoneNumber: string, accountKind?: AccountKind): Promise<UserRecord | undefined>;
  /** Display labels for the given ids; unknown ids are omitted. */
  listProfilesByIds(ids: string[]): Promise<UserProfileLabel[]>;
  /**
   * One page of members, newest first. Never returns credentials. Every "all members" read (the
   * administrator roster, the broadcast fan-out, the announcement broadcast) walks this page by page
   * until a short page proves the end — the previous `listUsers()` carried a hidden `LIMIT 500`, so a
   * broadcast silently reached only the 500 newest members.
   */
  listUsersPage(options: { limit: number; offset: number }): Promise<UserRecord[]>;
  /** Bounded role-filtered lookup (e.g., public verified scholar directory). */
  listUsersByRole(role: UserRole, options?: { limit?: number }): Promise<UserRecord[]>;
  /** The number of accounts holding `role` — the public landing's live verified-scholar count. */
  countUsersByRole(role: UserRole): Promise<number>;
  createUser(user: UserRecord): Promise<void>;
  /**
   * Writes the whole user row. When `event` is supplied, the update and the appended event commit
   * together — the seam the security producers use to make the domain write and its notification
   * intent atomic (`transactional-outbox-design.md` §5, §8).
   */
  updateUser(user: UserRecord, event?: OutboxEventInput): Promise<void>;
  /**
   * Conditionally stamps `last_login_at` / `updated_at` only while `deactivated_at IS NULL`,
   * avoiding full-row overwrites that could clobber a concurrent deactivation (P0-1).
   */
  touchUserLastLogin(userId: string, timestamp: string): Promise<boolean>;
  getSessionById(id: string): Promise<AuthSessionRecord | undefined>;
  createSession(session: AuthSessionRecord): Promise<void>;
  updateSession(session: AuthSessionRecord): Promise<void>;
  listSessionsByUserId(userId: string): Promise<AuthSessionRecord[]>;
  /**
   * Mints a code. When `event` is supplied, the insert and the appended event commit together — the
   * seam the `security.reset_requested` producer uses (`transactional-outbox-design.md` §5, §8).
   */
  createVerificationCode(record: VerificationCodeRecord, event?: OutboxEventInput): Promise<void>;
  /** The newest code for a `(user, purpose)` pair, used to redeem a session-scoped code (2b §6.2). */
  getLatestVerificationCode(
    userId: string,
    purpose: VerificationCodePurpose,
  ): Promise<VerificationCodeRecord | undefined>;
  /** The code matching a hash for a purpose, used by the session-less reset confirm (2b deviations). */
  getVerificationCodeByHash(
    codeHash: string,
    purpose: VerificationCodePurpose,
  ): Promise<VerificationCodeRecord | undefined>;
  updateVerificationCode(record: VerificationCodeRecord): Promise<void>;
  /**
   * Applies a confirmed password reset as **one unit of work** — the new password, the spent reset
   * code, the session-family revocation, and the device wipe commit or roll back together, so a
   * mid-reset crash can never leave the account partially reset (`WP-C confirmPasswordReset`).
   */
  applyPasswordReset(commit: PasswordResetCommit): Promise<void>;
  rotateSession(session: AuthSessionRecord): Promise<boolean>;
  revokeSessionsByFamilyId(familyId: string, reason: SessionRevokeReason): Promise<void>;
  /** Bulk-revokes every active session belonging to `userId` in a single atomic statement (P1-5). */
  revokeAllSessionsByUserId(userId: string, revokedAt: string, reason: SessionRevokeReason): Promise<void>;
  getDeviceByUserAndHash(userId: string, deviceHash: string): Promise<AuthDeviceRecord | undefined>;
  getDeviceById(id: string): Promise<AuthDeviceRecord | undefined>;
  /** Every device the member has signed in from, newest-seen first. */
  listDevicesByUserId(userId: string): Promise<AuthDeviceRecord[]>;
  /**
   * Stores a newly-remembered device. When `event` is supplied, the insert and the appended event
   * commit together — the seam the `security.new_device` producer uses
   * (`transactional-outbox-design.md` §5, §8).
   */
  createDevice(record: AuthDeviceRecord, event?: OutboxEventInput): Promise<void>;
  /**
   * Atomically stores a newly-remembered device **only when** the account's device count is below
   * `limit` (or `limit` is `undefined`, meaning no cap), returning whether the row was stored.
   * Concurrent new-device sign-ins for one account are serialized behind a per-account lock, so two
   * simultaneous requests cannot both pass the cap check and push the account past its plan limit
   * (the device-limit race). When `event` is supplied it commits with the insert.
   */
  createDeviceWithinLimit(
    record: AuthDeviceRecord,
    limit: number | undefined,
    event?: OutboxEventInput,
  ): Promise<boolean>;
  setDeviceName(id: string, name: string): Promise<void>;
  touchDevice(id: string, lastSeenAt: string): Promise<void>;
  deleteDevice(id: string): Promise<void>;
  deleteDevicesByUserId(userId: string, exceptDeviceId?: string): Promise<void>;
  /** The admin authenticator credential for a user, confirmed or pending (WP-C). */
  getTotpCredential(userId: string): Promise<TotpCredentialRecord | undefined>;
  /** Insert or replace the admin authenticator credential for a user (WP-C). */
  upsertTotpCredential(record: TotpCredentialRecord): Promise<void>;
  /**
   * Stores a *pending* authenticator credential only when the account holds none, returning whether
   * this call stored one. Unlike `upsertTotpCredential` it never replaces an existing row: two
   * concurrent first-time sign-ins would otherwise each mint a secret and the later write would win,
   * so one caller would show a secret the account does not hold — and a delayed write could even clear
   * an enrolment another call had already confirmed (WP-C, enrolment-overwrite race).
   */
  initializeTotpCredential(record: TotpCredentialRecord): Promise<boolean>;
  /**
   * Claims a pending authenticator enrolment in one conditional write: stamps `confirmed_at` and the
   * spent `step` **only while the credential is still unconfirmed**, returning whether this call
   * claimed it. The read-then-`upsertTotpCredential` it replaces let two concurrent confirmations both
   * observe a pending credential, each replace the other's recovery-code batch, and both return a
   * session (WP-C, enrolment-confirmation race).
   */
  claimTotpEnrollment(userId: string, step: number | undefined, confirmedAt: string): Promise<boolean>;
  /**
   * Advance the authenticator replay guard to `step` in one conditional write, returning whether it
   * moved. The guard is monotonic: it only advances when `step` is above the stored value, so two
   * requests holding the same code resolve through the store rather than a read-then-write race, and
   * a step at or below the highest consumed one is refused (WP-C, C11).
   */
  consumeTotpStep(userId: string, step: number, updatedAt: string): Promise<boolean>;
  /** Every recovery code a user holds, spent or not (WP-C). */
  getRecoveryCodesByUserId(userId: string): Promise<RecoveryCodeRecord[]>;
  /** Mint a fresh batch of recovery codes, replacing nothing on its own (WP-C). */
  createRecoveryCodes(records: RecoveryCodeRecord[]): Promise<void>;
  /** Mark one recovery code spent; returns whether an unused row was stamped (WP-C). */
  consumeRecoveryCode(id: string, usedAt: string): Promise<boolean>;
  /** Remove every recovery code a user holds, used when re-enrolling (WP-C). */
  deleteRecoveryCodesByUserId(userId: string): Promise<void>;
  /** Append one admin authn audit row (best-effort at the call site) (WP-C). */
  createAdminAudit(record: AdminAuditRecord): Promise<void>;
  /** The admin authn audit trail, newest-first, optionally scoped to a user (WP-C). */
  listAdminAudit(options?: { limit?: number; userId?: string }): Promise<AdminAuditRecord[]>;
};
