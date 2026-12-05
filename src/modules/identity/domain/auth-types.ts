import type { VerificationCodePurpose } from "@/src/modules/identity/domain/auth-codes";
import type { DeviceType } from "@/src/modules/identity/domain/device-classification";

export type UserRole = "learner" | "scholar" | "admin";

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

export type SessionRevokeReason =
  | "logout"
  | "password_change"
  | "password_reset"
  | "family_reuse"
  | "cap_evicted"
  | "admin_revoke"
  | "device_revoke";

export type AuthSessionRecord = {
  id: string;
  userId: string;
  familyId: string;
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

export type AccessTokenClaims = {
  sub: string;
  sessionId: string;
  phoneNumber?: string;
  /** Whether the account email was proven when the token was minted (the edge gate reads this). */
  emailVerified: boolean;
  roles: UserRole[];
  type: "access";
};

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
};

export type AuthRepository = {
  getUserById(id: string): Promise<UserRecord | undefined>;
  getUserByEmail(email: string): Promise<UserRecord | undefined>;
  getUserByPhone(phoneNumber: string): Promise<UserRecord | undefined>;
  /** Display labels for the given ids; unknown ids are omitted. */
  listProfilesByIds(ids: string[]): Promise<UserProfileLabel[]>;
  /** Every member, newest first. The administrator roster reads this; it never returns credentials. */
  listUsers(): Promise<UserRecord[]>;
  /** Bounded role-filtered lookup (e.g., public verified scholar directory). */
  listUsersByRole(role: UserRole, options?: { limit?: number }): Promise<UserRecord[]>;
  createUser(user: UserRecord): Promise<void>;
  updateUser(user: UserRecord): Promise<void>;
  getSessionById(id: string): Promise<AuthSessionRecord | undefined>;
  createSession(session: AuthSessionRecord): Promise<void>;
  updateSession(session: AuthSessionRecord): Promise<void>;
  listSessionsByUserId(userId: string): Promise<AuthSessionRecord[]>;
  createVerificationCode(record: VerificationCodeRecord): Promise<void>;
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
  rotateSession(session: AuthSessionRecord): Promise<boolean>;
  revokeSessionsByFamilyId(familyId: string, reason: SessionRevokeReason): Promise<void>;
  getDeviceByUserAndHash(userId: string, deviceHash: string): Promise<AuthDeviceRecord | undefined>;
  getDeviceById(id: string): Promise<AuthDeviceRecord | undefined>;
  /** Every device the member has signed in from, newest-seen first. */
  listDevicesByUserId(userId: string): Promise<AuthDeviceRecord[]>;
  createDevice(record: AuthDeviceRecord): Promise<void>;
  setDeviceName(id: string, name: string): Promise<void>;
  touchDevice(id: string, lastSeenAt: string): Promise<void>;
  deleteDevice(id: string): Promise<void>;
  deleteDevicesByUserId(userId: string, exceptDeviceId?: string): Promise<void>;
};
