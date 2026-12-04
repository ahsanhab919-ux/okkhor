# Okkhor Identity Hardening (SP2 — sub-phase 2b) — Implementation Plan

- **Date:** 2026-12-04
- **Design spec:** `docs/superpowers/specs/2026-12-04-identity-hardening-2b-design.md` (commit `6d52384`)
- **Source report:** `docs/security/2026-12-04-security-audit-report.md`
- **Branch:** `development`
- **Scope (sub-phase 2b only):** finding **L10 (email half)** — make the account **email-first**
  (`email` becomes the required, unique identifier; `phone_number` becomes optional), gate full
  platform access behind **email verification**, and fold password resets into one generalized
  **`auth_verification_codes`** table.
- **Out of scope here:** sub-phase **2c** (optional mobile enrollment + SMS verification, `phone_verify`),
  **2d** (new-device step-up / real OTP, `auth_devices`, `login_stepup`), **L12** (password policy),
  **SP3**, **SP4**.

> The SP2 spec (§11, decision D1) gives **each sub-phase its own plan**. This is the plan for **2b**;
> 2c/2d will each get their own plan later. Predecessor: `docs/plans/2026-12-04-identity-hardening-2a.md`
> (shipped, commit `1e83c24`).

## Deviations from the 2b spec (recorded)

- **A by-hash code lookup for password-reset confirm.** The spec (§6.2) named only a `(userId, purpose)`
  code lookup, but `confirmPasswordReset` runs with **no session** and therefore no `userId` — its
  body carries only `{ token, newPassword }` (§6.1 keeps `passwordResetConfirmSchema` unchanged). The
  repository therefore gains a `getVerificationCodeByHash(codeHash, purpose)` method so reset confirm
  can redeem a code without a session. Email verification (which has the actor) uses the spec's
  `(userId, purpose)` lookup as designed.
- **Clearing the account email is refused.** `email` is the required identifier after 2b, so `setEmail`
  / `updateProfile` reject an attempt to clear it (`AUTH_VALIDATION_FAILED`, 400) rather than nulling a
  required field. The two profile schemas keep their spec-unchanged declarations (§6.1); only the
  service's write path enforces the new "required" invariant.

## Global constraints

1. **No backward-compatibility shims.** Okkhor has no external API consumers (2b spec §3); the
   register/login/reset contract changes directly.
2. **2b is one compiler-guided sweep.** The account identifier moves from `phoneNumber` to `email`
   (`UserProfile.email` becomes required). Until every consumer is updated the repository does not
   typecheck as a whole, so tasks are ordered by layer and each task's **focused** verification is
   `npx vitest run <the files named in that task>` (vitest transpiles each file independently). The
   **full gate** — `npm run typecheck && npm run lint && npm test` (plus `npm run test:postgres`) — runs
   once in the final task, exactly as 2a deferred it.
3. **Sequential execution.** Tasks are ordered; later tasks depend on earlier ones (see the table).
4. **Commit after every task.** Conventional commit, e.g.
   `feat(identity): make the account email-first with a verification gate (2b §6.1)`.

## Decomposition

| # | Title | Owner | Files (created/modified) | Depends on |
|---|-------|-------|--------------------------|-----------|
| 1 | Domain — verification-code primitives, email-first types, TTLs | code-implementer | `src/modules/identity/domain/auth-codes.ts`, `auth-config.ts`, `auth-errors.ts`, `auth-types.ts`, `auth-jwt.ts`, `auth-schemas.ts`; delete `tests/unit/auth-codes.test.ts`; create `tests/unit/auth-verification-code.test.ts` | — |
| 2 | Platform — widen the notification destination | code-implementer | `src/modules/platform/domain/notification-types.ts`, `src/modules/platform/infrastructure/log-notification-channel.ts`, `sms-notification-channel.ts`; create `tests/unit/notification-destination.test.ts` | — |
| 3 | Infrastructure — email index + verification-code CRUD | code-implementer | `src/modules/identity/infrastructure/auth-store.ts`, `postgres-auth-repository.ts`; create `tests/unit/auth-store.test.ts` | 1 |
| 4 | Application — email-first flows, verification use cases, resolver guard | code-implementer | `src/modules/identity/application/auth-service.ts`, `auth-rate-limit.ts`; `tests/unit/auth-service.test.ts`, `tests/unit/auth-rate-limit.test.ts` | 1, 2, 3 |
| 5 | Edge — unverified-claim gate + `/auth/verify` matcher | code-implementer | `middleware.ts`; `tests/integration/auth-middleware.test.ts`, `tests/unit/auth-navigation.test.ts` | 1 |
| 6 | API — verify-email routes + allow-unverified session consumers | code-implementer | `app/api/auth/verify-email/route.ts` (new), `app/api/auth/verify-email/confirm/route.ts` (new), `app/api/auth/session/route.ts`, `refresh/route.ts`, `logout/route.ts`, `login/route.ts`; create `tests/integration/auth-email-verification.test.ts` | 4 |
| 7 | Client & UI & i18n — verify screen, email-first panel, phone-optional consumers | code-implementer | `src/modules/identity/client/session-client.ts`, `ui/credential-auth-panel.tsx`, `ui/email-verification-panel.tsx` (new), `ui/protected-workspace-shell.tsx`, `ui/email-settings-form.tsx`, `app/(okhor)/auth/page.tsx`, `app/(okhor)/auth/verify/page.tsx` (new), `app/api/membership/membership-actor.ts`, `app/api/payments/checkout/route.ts`, `app/api/notification-preferences.ts`, `src/modules/experience/i18n/messages/{en,bn}/identity.ts`; `tests/unit/{session-client,i18n,notification-preferences}.test.ts`, `tests/integration/auth-page.test.tsx` | 4, 6 |
| 8 | Data — migration, demo seed, Postgres verifier | code-implementer | `migrations/20261204120000_identity_email_first.cjs` (new), `scripts/seed-demo.ts`, `scripts/verify-postgres-auth.ts` | 1 |
| 9 | Test-suite migration — remaining email-first fixtures | code-implementer | `tests/unit/{auth-registration,security,security-hardening}.test.ts`, `tests/integration/auth-routes.test.ts`, `tests/postgres/postgres-repositories.test.ts` | all |
| 10 | Final verification gate | code-implementer | — | all |

---

## Task 1 — Domain: verification-code primitives, email-first types, TTLs

Owner: `code-implementer`. Files: `src/modules/identity/domain/auth-codes.ts`,
`src/modules/identity/domain/auth-config.ts`, `src/modules/identity/domain/auth-errors.ts`,
`src/modules/identity/domain/auth-types.ts`, `src/modules/identity/domain/auth-jwt.ts`,
`src/modules/identity/domain/auth-schemas.ts`; delete `tests/unit/auth-codes.test.ts`; create
`tests/unit/auth-verification-code.test.ts`.

### Step 1 — Write the failing test

Create `tests/unit/auth-verification-code.test.ts`:

```ts
import { describe, expect, it } from "vitest";

import {
  VERIFICATION_CODE_LENGTH,
  generateVerificationCode,
} from "@/src/modules/identity/domain/auth-codes";

describe("verification codes", () => {
  it("issues a 6-digit numeric code", () => {
    expect(VERIFICATION_CODE_LENGTH).toBe(6);

    for (let draw = 0; draw < 50; draw += 1) {
      expect(generateVerificationCode()).toMatch(/^\d{6}$/);
    }
  });

  it("does not return one constant across a sample", () => {
    const codes = new Set(Array.from({ length: 50 }, () => generateVerificationCode()));

    expect(codes.size).toBeGreaterThan(1);
  });
});
```

Delete `tests/unit/auth-codes.test.ts` — its subject (the reset-only helper) no longer exists.

### Step 2 — Run and watch it fail

`npx vitest run tests/unit/auth-verification-code.test.ts` → fails: `generateVerificationCode` is not
exported (today the module exports `PASSWORD_RESET_CODE_LENGTH` / `generatePasswordResetCode`).

### Step 3 — Implement

**`src/modules/identity/domain/auth-codes.ts`** — generalize the reset-only helper to a purpose-scoped
verification code:

```ts
import { randomInt } from "node:crypto";

/**
 * The verification-code length. A 6-digit numeric code is typeable on a feature phone, unlike the
 * 48-character hex token it replaced. Its short space is safe because a code is single-use,
 * time-boxed, purpose-scoped, and every confirm endpoint is rate-limited
 * (`2026-12-04-identity-hardening-2b-design.md` §6.2).
 */
export const VERIFICATION_CODE_LENGTH = 6;

/**
 * The purposes a verification code may serve. One table backs every purpose (2b §6.2):
 * `email_verify` and `password_reset` land in 2b; `phone_verify` (2c) and `login_stepup` (2d) are the
 * purposes later sub-phases consume.
 */
export type VerificationCodePurpose = "email_verify" | "phone_verify" | "login_stepup" | "password_reset";

/**
 * Generates a cryptographically secure numeric code, zero-padded to a fixed length so every code is
 * exactly `VERIFICATION_CODE_LENGTH` digits (for example `"007123"`).
 */
export function generateVerificationCode(): string {
  const exclusiveMax = 10 ** VERIFICATION_CODE_LENGTH;

  return randomInt(0, exclusiveMax).toString().padStart(VERIFICATION_CODE_LENGTH, "0");
}
```

**`src/modules/identity/domain/auth-config.ts`** — add the email-verification TTL and resend cooldown
next to the reset TTL (leave the rest of the file unchanged):

```ts
export const ACCESS_TOKEN_COOKIE = "okkhor_access";
export const REFRESH_TOKEN_COOKIE = "okkhor_refresh";

export const ACCESS_TOKEN_MAX_AGE_SECONDS = 60 * 15;
export const REFRESH_TOKEN_MAX_AGE_SECONDS = 60 * 60 * 24 * 7;
export const PASSWORD_RESET_MAX_AGE_SECONDS = 60 * 15;
export const EMAIL_VERIFICATION_MAX_AGE_SECONDS = 60 * 15;
export const EMAIL_VERIFICATION_RESEND_COOLDOWN_SECONDS = 60;
```

**`src/modules/identity/domain/auth-errors.ts`** — add `AUTH_EMAIL_UNVERIFIED` to the code union:

```ts
export class AuthError extends Error {
  constructor(
    message: string,
    public readonly code:
      | "AUTH_VALIDATION_FAILED"
      | "AUTH_USER_EXISTS"
      | "AUTH_INVALID_CREDENTIALS"
      | "AUTH_UNAUTHORIZED"
      | "AUTH_FORBIDDEN"
      | "AUTH_TOKEN_INVALID"
      | "AUTH_TOKEN_EXPIRED"
      | "AUTH_RESET_INVALID"
      | "AUTH_VERIFICATION_INVALID"
      | "AUTH_EMAIL_UNVERIFIED"
      | "AUTH_RATE_LIMITED"
      | "AUTH_PASSWORD_MISMATCH"
      | "AUTH_SESSION_NOT_FOUND"
      | "AUTH_USER_NOT_FOUND",
    public readonly status: number,
  ) {
    super(message);
    this.name = "AuthError";
  }
}
```

**`src/modules/identity/domain/auth-types.ts`** — email-first identity, the widened claims, the
`VerificationCodeRecord`, and the repository/store contract:

```ts
import type { VerificationCodePurpose } from "@/src/modules/identity/domain/auth-codes";

export type UserRole = "learner" | "scholar" | "admin";

export type UserProfile = {
  id: string;
  /** The account identifier: required, unique, and proven before the platform opens (2b §6.1). */
  email: string;
  /** Optional personal contact; unique when present (`phone_number` is unique-when-present, 2b §7). */
  phoneNumber?: string;
  displayName: string;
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

/**
 * The public footprint of a member: the only member shape a profile page may render. It deliberately
 * excludes `email`, `phoneNumber`, `locale`, `lastLoginAt`, `updatedAt`, and `passwordUpdatedAt` so no
 * sensitive field can leak through a profile route (`member-profile-slice.md` §5, §7).
 */
export type PublicProfile = {
  id: string;
  displayName: string;
  roles: UserRole[];
  createdAt: string;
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

export type AuthSessionRecord = {
  id: string;
  userId: string;
  refreshTokenHash: string;
  createdAt: string;
  expiresAt: string;
  revokedAt?: string;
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
  isCurrent: boolean;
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
  type: "refresh";
};

export type AuthStore = {
  usersById: Map<string, UserRecord>;
  usersByEmail: Map<string, string>;
  usersByPhone: Map<string, string>;
  sessionsById: Map<string, AuthSessionRecord>;
  verificationCodeById: Map<string, VerificationCodeRecord>;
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
};
```

**`src/modules/identity/domain/auth-jwt.ts`** — carry `emailVerified` and the optional `phoneNumber`
through signing and both verifiers:

```ts
import { jwtVerify } from "jose";
import jwt from "jsonwebtoken";

import {
  ACCESS_TOKEN_MAX_AGE_SECONDS,
  REFRESH_TOKEN_MAX_AGE_SECONDS,
  getAuthSecret,
  getAuthSecretKey,
} from "@/src/modules/identity/domain/auth-config";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";
import type { AccessTokenClaims, RefreshTokenClaims, UserProfile } from "@/src/modules/identity/domain/auth-types";

export async function signAccessToken(user: UserProfile, sessionId: string) {
  return jwt.sign(
    {
      phoneNumber: user.phoneNumber,
      emailVerified: user.emailVerifiedAt !== undefined,
      roles: user.roles,
      sessionId,
      type: "access",
    } satisfies Omit<AccessTokenClaims, "sub">,
    getAuthSecret(),
    {
      algorithm: "HS256",
      subject: user.id,
      expiresIn: ACCESS_TOKEN_MAX_AGE_SECONDS,
    },
  );
}

export async function signRefreshToken(userId: string, sessionId: string) {
  return jwt.sign(
    {
      sessionId,
      type: "refresh",
    } satisfies Omit<RefreshTokenClaims, "sub">,
    getAuthSecret(),
    {
      algorithm: "HS256",
      subject: userId,
      expiresIn: REFRESH_TOKEN_MAX_AGE_SECONDS,
    },
  );
}

export async function verifyAccessToken(token: string): Promise<AccessTokenClaims> {
  try {
    const payload = jwt.verify(token, getAuthSecret(), { algorithms: ["HS256"] }) as jwt.JwtPayload;

    if (payload.type !== "access" || typeof payload.sub !== "string" || typeof payload.sessionId !== "string") {
      throw new AuthError("Access token is invalid.", "AUTH_TOKEN_INVALID", 401);
    }

    return {
      sub: payload.sub,
      sessionId: payload.sessionId,
      phoneNumber: typeof payload.phoneNumber === "string" ? payload.phoneNumber : undefined,
      emailVerified: payload.emailVerified === true,
      roles: Array.isArray(payload.roles) ? (payload.roles as UserProfile["roles"]) : ["learner"],
      type: "access",
    };
  } catch {
    throw new AuthError("Access token is invalid or expired.", "AUTH_TOKEN_INVALID", 401);
  }
}

export async function verifyRefreshToken(token: string): Promise<RefreshTokenClaims> {
  try {
    const payload = jwt.verify(token, getAuthSecret(), { algorithms: ["HS256"] }) as jwt.JwtPayload;

    if (payload.type !== "refresh" || typeof payload.sub !== "string" || typeof payload.sessionId !== "string") {
      throw new AuthError("Refresh token is invalid.", "AUTH_TOKEN_INVALID", 401);
    }

    return {
      sub: payload.sub,
      sessionId: payload.sessionId,
      type: "refresh",
    };
  } catch {
    throw new AuthError("Refresh token is invalid or expired.", "AUTH_TOKEN_INVALID", 401);
  }
}

export async function verifyAccessTokenEdge(token: string): Promise<AccessTokenClaims> {
  try {
    const { payload } = await jwtVerify(token, getAuthSecretKey(), { algorithms: ["HS256"] });

    if (payload.type !== "access" || typeof payload.sub !== "string" || typeof payload.sessionId !== "string") {
      throw new AuthError("Access token is invalid.", "AUTH_TOKEN_INVALID", 401);
    }

    return {
      sub: payload.sub,
      sessionId: payload.sessionId,
      phoneNumber: typeof payload.phoneNumber === "string" ? payload.phoneNumber : undefined,
      emailVerified: payload.emailVerified === true,
      roles: Array.isArray(payload.roles) ? (payload.roles as UserProfile["roles"]) : ["learner"],
      type: "access",
    };
  } catch {
    throw new AuthError("Access token is invalid or expired.", "AUTH_TOKEN_INVALID", 401);
  }
}
```

**`src/modules/identity/domain/auth-schemas.ts`** — email-first register/login/reset/provision with an
optional phone. The two profile schemas, `passwordChangeSchema`, and `passwordResetConfirmSchema` keep
their shape; only the code-length import changes:

```ts
import { z } from "zod";

import { VERIFICATION_CODE_LENGTH } from "@/src/modules/identity/domain/auth-codes";
import { isValidBangladeshPhone, normalizeBangladeshPhone } from "@/src/modules/identity/domain/phone-auth";

const passwordSchema = z
  .string()
  .min(8, "Password must be at least 8 characters.")
  .max(128, "Password must be 128 characters or fewer.")
  .regex(/[A-Za-z]/, "Password must include at least one letter.")
  .regex(/\d/, "Password must include at least one number.");

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * The required account identifier email (2b §6.1). It is the key every login, reset, and uniqueness
 * check now uses, so it is required wherever the old phone number was.
 */
const emailSchema = z
  .string()
  .trim()
  .min(1, "Enter your email address.")
  .max(160, "Email must be 160 characters or fewer.")
  .regex(EMAIL_PATTERN, "Enter a valid email address.");

/**
 * An optional phone number. An empty string means "no phone", so a form can omit it; a present value
 * is normalized to E.164 and validated (`phone-auth`). Unique when present, never an identifier.
 */
const optionalPhoneSchema = z
  .string()
  .trim()
  .optional()
  .transform((value) => (value === undefined || value.length === 0 ? undefined : normalizeBangladeshPhone(value)))
  .refine(
    (value) => value === undefined || isValidBangladeshPhone(value),
    "Enter a valid Bangladesh mobile number.",
  );

/**
 * An optional email used only by the profile-edit schemas. An empty string is treated as "no value",
 * so a PATCH can clear a soft field. It is validated only when present
 * (`password-reset-delivery-slice.md` §5, §6).
 */
const optionalEmailSchema = z
  .string()
  .trim()
  .max(160, "Email must be 160 characters or fewer.")
  .refine((value) => value.length === 0 || EMAIL_PATTERN.test(value), "Enter a valid email address.")
  .transform((value) => (value.length === 0 ? undefined : value));

export const registrationSchema = z.object({
  email: emailSchema,
  phoneNumber: optionalPhoneSchema,
  displayName: z.string().trim().min(2).max(80),
  password: passwordSchema,
  locale: z.string().default("bn-BD"),
});

/**
 * The trusted provisioning schema — the only shape that may carry explicit roles. Not reachable from
 * any route handler; used by seeds and tests (spec §6.2, decision D4).
 */
export const provisionUserSchema = registrationSchema.extend({
  roles: z.array(z.enum(["learner", "scholar", "admin"])).default(["learner"]),
});

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(128),
});

export const passwordResetRequestSchema = z.object({
  email: emailSchema,
});

export const passwordResetConfirmSchema = z.object({
  token: z
    .string()
    .trim()
    .regex(
      new RegExp(`^\\d{${VERIFICATION_CODE_LENGTH}}$`),
      `Enter the ${VERIFICATION_CODE_LENGTH}-digit reset code.`,
    ),
  newPassword: passwordSchema,
});

/**
 * The email-verification entry behind `POST /api/auth/verify-email/confirm` (2b §6.3, §6.7): the
 * 6-digit code the member typed. The account comes from the session, never the body.
 */
export const emailVerificationConfirmSchema = z.object({
  code: z
    .string()
    .trim()
    .regex(
      new RegExp(`^\\d{${VERIFICATION_CODE_LENGTH}}$`),
      `Enter the ${VERIFICATION_CODE_LENGTH}-digit verification code.`,
    ),
});

/** The owner-only email edit: a valid address sets it, an empty string clears it. */
export const profileEmailUpdateSchema = z.object({
  email: optionalEmailSchema,
});

const editableDisplayNameSchema = z
  .string()
  .trim()
  .min(2, "Display name must be at least 2 characters.")
  .max(80, "Display name must be 80 characters or fewer.");

/**
 * The owner-only profile edit behind `PATCH /api/auth/profile` (`settings-slice.md` §6): either a
 * display name, an email, or both. Every field is optional but the payload must carry one, and an
 * empty email string still carries the key (so the presence of the key, not its value, decides
 * whether the email branch runs).
 */
export const profileUpdateSchema = z
  .object({
    displayName: editableDisplayNameSchema.optional(),
    email: optionalEmailSchema.optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: "Provide a display name or an email to update.",
  });

/**
 * The owner-only password change behind `PATCH /api/auth/password`
 * (`security-settings-slice.md` §6.3): the current password to prove possession, and a new password
 * that must satisfy the same policy as registration.
 */
export const passwordChangeSchema = z.object({
  currentPassword: z.string().min(1, "Enter your current password.").max(128),
  newPassword: passwordSchema,
});

export type RegistrationInput = z.infer<typeof registrationSchema>;
/** Public provisioning input: `roles` is optional and defaults to `["learner"]` when omitted. */
export type ProvisionUserInput = z.input<typeof provisionUserSchema>;
/** The validated provisioning shape (post-parse), with `roles` defaulted and `locale` resolved. */
export type ProvisionedUser = z.output<typeof provisionUserSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type PasswordResetRequestInput = z.infer<typeof passwordResetRequestSchema>;
export type PasswordResetConfirmInput = z.infer<typeof passwordResetConfirmSchema>;
export type EmailVerificationConfirmInput = z.infer<typeof emailVerificationConfirmSchema>;
export type ProfileEmailUpdateInput = z.infer<typeof profileEmailUpdateSchema>;
export type ProfileUpdateInput = z.infer<typeof profileUpdateSchema>;
export type PasswordChangeInput = z.infer<typeof passwordChangeSchema>;
```

### Step 4 — Run to pass

```
npx vitest run tests/unit/auth-verification-code.test.ts
```

Green. (The rest of the suite does not typecheck yet — the consumers land in Tasks 3–9; the full gate
is Task 10.)

### Step 5 — Commit

```
feat(identity): generalize verification codes and make identity email-first at the domain layer (2b)
```

---

## Task 2 — Platform: widen the notification destination

Owner: `code-implementer`. Files: `src/modules/platform/domain/notification-types.ts`,
`src/modules/platform/infrastructure/log-notification-channel.ts`,
`src/modules/platform/infrastructure/sms-notification-channel.ts`; create
`tests/unit/notification-destination.test.ts`.

Depends on: none. (`email-notification-channel.ts` needs no change — it already returns early when the
destination has no `email`.)

### Step 1 — Write the failing test

Create `tests/unit/notification-destination.test.ts`:

```ts
import { afterEach, describe, expect, it, vi } from "vitest";

import type { NotificationDestination } from "@/src/modules/platform/domain/notification-types";
import {
  createLogNotificationChannel,
  getLastNotificationMessageForTesting,
  resetLogNotificationChannelForTesting,
} from "@/src/modules/platform/infrastructure/log-notification-channel";
import {
  createSmsNotificationChannel,
  resetSmsNotificationChannelForTesting,
} from "@/src/modules/platform/infrastructure/sms-notification-channel";

const emailOnly: NotificationDestination = { email: "member@example.com" };
const phoneOnly: NotificationDestination = { phoneNumber: "+8801712345678" };

describe("notification destination", () => {
  afterEach(() => {
    resetLogNotificationChannelForTesting();
    resetSmsNotificationChannelForTesting();
    vi.restoreAllMocks();
  });

  it("accepts an email-only destination and a phone-only destination", () => {
    expect(emailOnly).toEqual({ email: "member@example.com" });
    expect(phoneOnly).toEqual({ phoneNumber: "+8801712345678" });
  });

  it("records and renders an email-only message through the log channel", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => {});

    await createLogNotificationChannel().send({ destination: emailOnly, subject: "Verify", body: "123456" });

    expect(getLastNotificationMessageForTesting()?.destination).toEqual(emailOnly);
    expect(info).toHaveBeenCalledWith(expect.stringContaining("member@example.com"));
  });

  it("skips the SMS channel silently when the destination carries no phone number", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");

    await createSmsNotificationChannel().send({ destination: emailOnly, subject: "Verify", body: "123456" });

    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
```

### Step 2 — Run and watch it fail

`npx vitest run tests/unit/notification-destination.test.ts` → fails: `emailOnly` has no `phoneNumber`
(required today), the log channel reads `message.destination.phoneNumber` as if it were present, and
the SMS channel would reach for a URL instead of skipping.

### Step 3 — Implement

**`src/modules/platform/domain/notification-types.ts`** — make both contact points optional
(`NotificationMessage` and `NotificationChannel` are unchanged):

```ts
/**
 * The recipient's contact points. Email is the account identifier (2b §6.1); SMS reaches
 * `phoneNumber` only when the member has enrolled a mobile. A channel skips itself silently when
 * the contact point it needs is missing.
 */
export type NotificationDestination = {
  email?: string;
  phoneNumber?: string;
};
```

**`src/modules/platform/infrastructure/log-notification-channel.ts`** — replace the `send` method so
it renders whichever contact point is present:

```ts
    async send(message) {
      globalThis.__okkhorLastNotificationMessage = message;
      const recipient = message.destination.email ?? message.destination.phoneNumber ?? "(unknown)";
      console.info(`[notification:log] ${recipient} :: ${message.body}`);
    },
```

**`src/modules/platform/infrastructure/sms-notification-channel.ts`** — widen `buildRequestBody` and
return early without a phone (mirroring the email channel):

```ts
function buildRequestBody(message: { destination: { phoneNumber?: string }; body: string }) {
  const sender = process.env.NOTIFICATION_SMS_SENDER;

  return {
    to: message.destination.phoneNumber,
    ...(sender ? { sender } : {}),
    body: message.body,
  };
}
```

```ts
    async send(message) {
      if (!message.destination.phoneNumber) {
        return;
      }

      const url = process.env.NOTIFICATION_SMS_WEBHOOK_URL;
```

(Leave the rest of the SMS `send` body — the fetch, the error mapping, and the `finally` — as it is.)

### Step 4 — Run to pass

```
npx vitest run tests/unit/notification-destination.test.ts
```

Green.

### Step 5 — Commit

```
refactor(platform): make the notification destination email-first (2b)
```

---

## Task 3 — Infrastructure: email index + verification-code CRUD

Owner: `code-implementer`. Files: `src/modules/identity/infrastructure/auth-store.ts`,
`src/modules/identity/infrastructure/postgres-auth-repository.ts`; create
`tests/unit/auth-store.test.ts`.

Depends on: Task 1 (the `EmailVerification` types, the `VerificationCodeRecord`, and the widened
`AuthRepository`/`AuthStore` contract).

### Step 1 — Write the failing test

Create `tests/unit/auth-store.test.ts`:

```ts
import { beforeEach, describe, expect, it } from "vitest";

import type { UserRecord, VerificationCodeRecord } from "@/src/modules/identity/domain/auth-types";
import {
  getMemoryAuthRepository,
  resetAuthStoreForTesting,
} from "@/src/modules/identity/infrastructure/auth-store";

function member(overrides: Partial<UserRecord> = {}): UserRecord {
  return {
    id: "u-1",
    email: "member@example.com",
    displayName: "Test Member",
    locale: "bn-BD",
    roles: ["learner"],
    createdAt: "2026-12-04T00:00:00.000Z",
    updatedAt: "2026-12-04T00:00:00.000Z",
    passwordUpdatedAt: "2026-12-04T00:00:00.000Z",
    passwordHash: "hash",
    ...overrides,
  };
}

function code(overrides: Partial<VerificationCodeRecord> = {}): VerificationCodeRecord {
  return {
    id: "c-1",
    userId: "u-1",
    purpose: "email_verify",
    destination: "member@example.com",
    codeHash: "hash-1",
    createdAt: "2026-12-04T00:00:00.000Z",
    expiresAt: "2026-12-04T00:15:00.000Z",
    ...overrides,
  };
}

describe("memory auth repository", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
  });

  it("looks a member up by email and by phone", async () => {
    const repository = getMemoryAuthRepository();
    await repository.createUser(member({ phoneNumber: "+8801712345678" }));

    expect((await repository.getUserByEmail("member@example.com"))?.id).toBe("u-1");
    expect((await repository.getUserByPhone("+8801712345678"))?.id).toBe("u-1");
  });

  it("looks a member up by email when they have no phone number", async () => {
    const repository = getMemoryAuthRepository();
    await repository.createUser(member());

    expect((await repository.getUserByEmail("member@example.com"))?.id).toBe("u-1");
  });

  it("re-indexes the email when a member changes it", async () => {
    const repository = getMemoryAuthRepository();
    await repository.createUser(member());
    await repository.updateUser(member({ email: "new@example.com" }));

    expect(await repository.getUserByEmail("member@example.com")).toBeUndefined();
    expect((await repository.getUserByEmail("new@example.com"))?.id).toBe("u-1");
  });

  it("returns the newest verification code for a purpose", async () => {
    const repository = getMemoryAuthRepository();
    await repository.createVerificationCode(code({ id: "c-old", createdAt: "2026-12-04T00:00:00.000Z" }));
    await repository.createVerificationCode(
      code({ id: "c-new", createdAt: "2026-12-04T00:10:00.000Z", codeHash: "hash-2" }),
    );

    expect((await repository.getLatestVerificationCode("u-1", "email_verify"))?.id).toBe("c-new");
  });

  it("finds a verification code by hash and purpose", async () => {
    const repository = getMemoryAuthRepository();
    await repository.createVerificationCode(code({ codeHash: "hash-x" }));

    expect((await repository.getVerificationCodeByHash("hash-x", "email_verify"))?.id).toBe("c-1");
    expect(await repository.getVerificationCodeByHash("hash-x", "password_reset")).toBeUndefined();
  });

  it("marks a verification code used", async () => {
    const repository = getMemoryAuthRepository();
    await repository.createVerificationCode(code());
    await repository.updateVerificationCode(code({ usedAt: "2026-12-04T00:05:00.000Z" }));

    expect((await repository.getLatestVerificationCode("u-1", "email_verify"))?.usedAt).toBe(
      "2026-12-04T00:05:00.000Z",
    );
  });
});
```

### Step 2 — Run and watch it fail

`npx vitest run tests/unit/auth-store.test.ts` → fails: `usersByEmail`, `getUserByEmail`,
`verificationCodeById`, and the code-CRUD methods do not exist.

### Step 3 — Implement

**`src/modules/identity/infrastructure/auth-store.ts`** — replace the whole file. It gains an email
index, drops the password-reset store, and adds the verification-code store; `createUser`/`updateUser`
re-key the email and phone indexes so a contact change cannot leave a stale mapping:

```ts
import type {
  AuthRepository,
  AuthSessionRecord,
  AuthStore,
  UserRecord,
  VerificationCodeRecord,
} from "@/src/modules/identity/domain/auth-types";

declare global {
  var __okkhorAuthStore: AuthStore | undefined;
}

function createStore(): AuthStore {
  return {
    usersById: new Map(),
    usersByEmail: new Map(),
    usersByPhone: new Map(),
    sessionsById: new Map(),
    verificationCodeById: new Map(),
  };
}

function clearUserIndexes(store: AuthStore, userId: string) {
  for (const [email, id] of store.usersByEmail) {
    if (id === userId) {
      store.usersByEmail.delete(email);
    }
  }

  for (const [phone, id] of store.usersByPhone) {
    if (id === userId) {
      store.usersByPhone.delete(phone);
    }
  }
}

function createMemoryAuthRepository(): AuthRepository {
  return {
    async getUserById(id) {
      return getAuthStore().usersById.get(id);
    },
    async getUserByEmail(email) {
      const store = getAuthStore();
      const userId = store.usersByEmail.get(email);

      return userId ? store.usersById.get(userId) : undefined;
    },
    async getUserByPhone(phoneNumber) {
      const store = getAuthStore();
      const userId = store.usersByPhone.get(phoneNumber);

      return userId ? store.usersById.get(userId) : undefined;
    },
    async listProfilesByIds(ids) {
      const store = getAuthStore();

      return ids
        .map((id) => store.usersById.get(id))
        .filter((user): user is UserRecord => user !== undefined)
        .map((user) => ({ id: user.id, displayName: user.displayName }));
    },
    async listUsers() {
      return Array.from(getAuthStore().usersById.values()).sort((a, b) =>
        b.createdAt.localeCompare(a.createdAt),
      );
    },
    async listUsersByRole(role, options) {
      const limit = Math.min(Math.max(options?.limit ?? 100, 1), 200);
      return Array.from(getAuthStore().usersById.values())
        .filter((user) => user.roles.includes(role))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, limit);
    },
    async createUser(user) {
      const store = getAuthStore();
      store.usersById.set(user.id, user);
      store.usersByEmail.set(user.email, user.id);

      if (user.phoneNumber) {
        store.usersByPhone.set(user.phoneNumber, user.id);
      }
    },
    async updateUser(user) {
      const store = getAuthStore();
      store.usersById.set(user.id, user);
      clearUserIndexes(store, user.id);
      store.usersByEmail.set(user.email, user.id);

      if (user.phoneNumber) {
        store.usersByPhone.set(user.phoneNumber, user.id);
      }
    },
    async getSessionById(id) {
      return getAuthStore().sessionsById.get(id);
    },
    async createSession(session) {
      getAuthStore().sessionsById.set(session.id, session);
    },
    async updateSession(session) {
      getAuthStore().sessionsById.set(session.id, session);
    },
    async listSessionsByUserId(userId) {
      return Array.from(getAuthStore().sessionsById.values()).filter((session) => session.userId === userId);
    },
    async createVerificationCode(record) {
      getAuthStore().verificationCodeById.set(record.id, record);
    },
    async getLatestVerificationCode(userId, purpose) {
      const matches = Array.from(getAuthStore().verificationCodeById.values())
        .filter((record) => record.userId === userId && record.purpose === purpose)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

      return matches[0];
    },
    async getVerificationCodeByHash(codeHash, purpose) {
      return Array.from(getAuthStore().verificationCodeById.values()).find(
        (record) => record.codeHash === codeHash && record.purpose === purpose,
      );
    },
    async updateVerificationCode(record) {
      getAuthStore().verificationCodeById.set(record.id, record);
    },
  };
}

declare global {
  var __okkhorMemoryAuthRepository: AuthRepository | undefined;
}

export function getAuthStore(): AuthStore {
  if (!globalThis.__okkhorAuthStore) {
    globalThis.__okkhorAuthStore = createStore();
  }

  return globalThis.__okkhorAuthStore;
}

export function getMemoryAuthRepository(): AuthRepository {
  if (!globalThis.__okkhorMemoryAuthRepository) {
    globalThis.__okkhorMemoryAuthRepository = createMemoryAuthRepository();
  }

  return globalThis.__okkhorMemoryAuthRepository;
}

export function resetAuthStoreForTesting() {
  globalThis.__okkhorAuthStore = createStore();
  globalThis.__okkhorMemoryAuthRepository = createMemoryAuthRepository();
}
```

**`src/modules/identity/infrastructure/postgres-auth-repository.ts`** — apply these replacements.

Imports — drop `PasswordResetRecord`, add the verification-code types and purpose:

```ts
import type {
  AuthRepository,
  AuthSessionRecord,
  UserRole,
  UserRecord,
  VerificationCodeRecord,
} from "@/src/modules/identity/domain/auth-types";
import type { VerificationCodePurpose } from "@/src/modules/identity/domain/auth-codes";
```

Row types — make `email` required, `phone_number` nullable, add the verified timestamps, and swap the
password-reset row for a verification-code row:

```ts
type PostgresUserRow = {
  id: string;
  email: string;
  phone_number: string | null;
  display_name: string;
  locale: string;
  roles: UserRole[];
  created_at: string;
  updated_at: string;
  last_login_at: string | null;
  password_updated_at: string;
  password_hash: string;
  email_verified_at: string | null;
  phone_verified_at: string | null;
};

type PostgresVerificationCodeRow = {
  id: string;
  user_id: string;
  purpose: VerificationCodePurpose;
  destination: string;
  code_hash: string;
  created_at: string;
  expires_at: string;
  used_at: string | null;
};
```

Mappers — replace `mapUserRow` and `mapPasswordResetRow`:

```ts
function mapUserRow(row: PostgresUserRow): UserRecord {
  return {
    id: row.id,
    email: row.email,
    phoneNumber: row.phone_number || undefined,
    displayName: row.display_name,
    locale: row.locale,
    roles: row.roles,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    lastLoginAt: row.last_login_at || undefined,
    passwordUpdatedAt: row.password_updated_at,
    passwordHash: row.password_hash,
    emailVerifiedAt: row.email_verified_at || undefined,
    phoneVerifiedAt: row.phone_verified_at || undefined,
  };
}

function mapVerificationCodeRow(row: PostgresVerificationCodeRow): VerificationCodeRecord {
  return {
    id: row.id,
    userId: row.user_id,
    purpose: row.purpose,
    destination: row.destination,
    codeHash: row.code_hash,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
    usedAt: row.used_at || undefined,
  };
}
```

Add `getUserByEmail` next to `getUserByPhone`:

```ts
    async getUserByEmail(email) {
      const result = await pool.query<PostgresUserRow>("SELECT * FROM auth_users WHERE email = $1 LIMIT 1", [email]);

      return result.rows[0] ? mapUserRow(result.rows[0]) : undefined;
    },
```

Replace `createUser` and `updateUser` (email-first columns, nullable phone, verified timestamps):

```ts
    async createUser(user) {
      await pool.query(
        `
          INSERT INTO auth_users (
            id,
            email,
            phone_number,
            display_name,
            locale,
            roles,
            created_at,
            updated_at,
            last_login_at,
            password_updated_at,
            password_hash,
            email_verified_at,
            phone_verified_at
          ) VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8, $9, $10, $11, $12, $13)
        `,
        [
          user.id,
          user.email,
          user.phoneNumber ?? null,
          user.displayName,
          user.locale,
          JSON.stringify(user.roles),
          user.createdAt,
          user.updatedAt,
          user.lastLoginAt ?? null,
          user.passwordUpdatedAt,
          user.passwordHash,
          user.emailVerifiedAt ?? null,
          user.phoneVerifiedAt ?? null,
        ],
      );
    },
    async updateUser(user) {
      await pool.query(
        `
          UPDATE auth_users
          SET email = $2,
              phone_number = $3,
              display_name = $4,
              locale = $5,
              roles = $6::jsonb,
              created_at = $7,
              updated_at = $8,
              last_login_at = $9,
              password_updated_at = $10,
              password_hash = $11,
              email_verified_at = $12,
              phone_verified_at = $13
          WHERE id = $1
        `,
        [
          user.id,
          user.email,
          user.phoneNumber ?? null,
          user.displayName,
          user.locale,
          JSON.stringify(user.roles),
          user.createdAt,
          user.updatedAt,
          user.lastLoginAt ?? null,
          user.passwordUpdatedAt,
          user.passwordHash,
          user.emailVerifiedAt ?? null,
          user.phoneVerifiedAt ?? null,
        ],
      );
    },
```

Replace the three password-reset repository methods with the verification-code CRUD:

```ts
    async createVerificationCode(record) {
      await pool.query(
        `
          INSERT INTO auth_verification_codes (
            id,
            user_id,
            purpose,
            destination,
            code_hash,
            created_at,
            expires_at,
            used_at
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
        `,
        [
          record.id,
          record.userId,
          record.purpose,
          record.destination,
          record.codeHash,
          record.createdAt,
          record.expiresAt,
          record.usedAt ?? null,
        ],
      );
    },
    async getLatestVerificationCode(userId, purpose) {
      const result = await pool.query<PostgresVerificationCodeRow>(
        "SELECT * FROM auth_verification_codes WHERE user_id = $1 AND purpose = $2 ORDER BY created_at DESC LIMIT 1",
        [userId, purpose],
      );

      return result.rows[0] ? mapVerificationCodeRow(result.rows[0]) : undefined;
    },
    async getVerificationCodeByHash(codeHash, purpose) {
      const result = await pool.query<PostgresVerificationCodeRow>(
        "SELECT * FROM auth_verification_codes WHERE code_hash = $1 AND purpose = $2 ORDER BY created_at DESC LIMIT 1",
        [codeHash, purpose],
      );

      return result.rows[0] ? mapVerificationCodeRow(result.rows[0]) : undefined;
    },
    async updateVerificationCode(record) {
      await pool.query(
        `
          UPDATE auth_verification_codes
          SET user_id = $2,
              purpose = $3,
              destination = $4,
              code_hash = $5,
              created_at = $6,
              expires_at = $7,
              used_at = $8
          WHERE id = $1
        `,
        [
          record.id,
          record.userId,
          record.purpose,
          record.destination,
          record.codeHash,
          record.createdAt,
          record.expiresAt,
          record.usedAt ?? null,
        ],
      );
    },
```

(`getPostgresAuthRepository` stays as it is.)

### Step 4 — Run to pass

```
npx vitest run tests/unit/auth-store.test.ts
```

Green.

### Step 5 — Commit

```
refactor(identity): index users by email and store generalized verification codes (2b)
```

---

## Task 4 — Application: email-first flows, verification use cases, resolver guard

Owner: `code-implementer`. Files: `src/modules/identity/application/auth-service.ts`,
`src/modules/identity/application/auth-rate-limit.ts`; rewrite `tests/unit/auth-service.test.ts`;
extend `tests/unit/auth-rate-limit.test.ts`.

Depends on: Task 1 (email-first types + the two new error codes), Task 2 (the widened destination),
Task 3 (`getUserByEmail` + the verification-code CRUD).

### Step 1 — Write the failing test

Rewrite `tests/unit/auth-service.test.ts`:

```ts
import { compare } from "bcryptjs";
import { vi } from "vitest";

import {
  confirmPasswordReset,
  getSessionFromAccessToken,
  listMembers,
  loginUser,
  provisionUser,
  refreshUserSession,
  registerUser,
  requestEmailVerification,
  requestPasswordReset,
  setEmail,
  updateProfile,
  verifyEmail,
} from "@/src/modules/identity/application/auth-service";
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

  it("rotates refresh sessions", async () => {
    const registration = await provisionUser({ ...LEARNER, roles: ["learner"] });

    const refreshed = await refreshUserSession(registration.tokens.refreshToken);

    expect(refreshed.tokens.refreshToken).not.toBe(registration.tokens.refreshToken);

    const sessions = Array.from(getAuthStore().sessionsById.values());
    expect(sessions.some((session) => session.revokedAt)).toBe(true);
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

    const verified = await verifyEmail({ id: registered.user.id }, { code });

    expect(verified.user.emailVerifiedAt).toBeTruthy();
    await expect(getSessionFromAccessToken(verified.tokens.accessToken)).resolves.toBeTruthy();

    const record = Array.from(getAuthStore().verificationCodeById.values())[0];
    expect(record.usedAt).toBeTruthy();
  });

  it("rejects an unknown or already-used email-verification code", async () => {
    const registered = await registerUser({ ...LEARNER });

    await expect(verifyEmail({ id: registered.user.id }, { code: "000000" })).rejects.toMatchObject({
      code: "AUTH_VERIFICATION_INVALID",
      status: 400,
    });

    const code = lastDeliveredCode();
    await verifyEmail({ id: registered.user.id }, { code });

    await expect(verifyEmail({ id: registered.user.id }, { code })).rejects.toMatchObject({
      code: "AUTH_VERIFICATION_INVALID",
      status: 400,
    });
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

    const login = await loginUser({ email: "member@example.com", password: "Okkhor3030" });
    expect(login.user.displayName).toBe("Ahsan Habib");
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
```

Extend `tests/unit/auth-rate-limit.test.ts` with the two fail-closed cases (append before the closing
`});`):

```ts
  it("fails closed for the email-verify request scope when the ephemeral store is unavailable", async () => {
    process.env.EPHEMERAL_STORAGE_DRIVER = "redis";
    delete process.env.REDIS_URL;

    await expect(enforceAuthRateLimit("emailVerifyRequest", "203.0.113.10")).rejects.toMatchObject({
      code: "AUTH_RATE_LIMITED",
      status: 429,
    });
  });

  it("fails closed for the email-verify confirm scope when the ephemeral store is unavailable", async () => {
    process.env.EPHEMERAL_STORAGE_DRIVER = "redis";
    delete process.env.REDIS_URL;

    await expect(enforceAuthRateLimit("emailVerifyConfirm", "203.0.113.11")).rejects.toMatchObject({
      code: "AUTH_RATE_LIMITED",
      status: 429,
    });
  });
```

### Step 2 — Run and watch it fail

```
npx vitest run tests/unit/auth-service.test.ts tests/unit/auth-rate-limit.test.ts
```

Fails: `getSessionFromAccessToken` takes no options, `requestEmailVerification` and `verifyEmail` are
not exported, `registerUser` still keys on the phone number, and the two new rate-limit scopes do not
exist.

### Step 3 — Implement

**`src/modules/identity/application/auth-service.ts`** — apply these replacements.

Imports — swap the reset-only code helper for the generalized one, add the email-verification TTLs,
the verification-confirm schema/type, and the `VerificationCodeRecord`/`VerificationCodePurpose`
types:

```ts
import {
  ACCESS_TOKEN_MAX_AGE_SECONDS,
  EMAIL_VERIFICATION_MAX_AGE_SECONDS,
  PASSWORD_RESET_MAX_AGE_SECONDS,
  REFRESH_TOKEN_MAX_AGE_SECONDS,
} from "@/src/modules/identity/domain/auth-config";
import {
  generateVerificationCode,
  type VerificationCodePurpose,
} from "@/src/modules/identity/domain/auth-codes";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";
import { signAccessToken, signRefreshToken, verifyAccessToken, verifyRefreshToken } from "@/src/modules/identity/domain/auth-jwt";
import {
  type EmailVerificationConfirmInput,
  emailVerificationConfirmSchema,
  type LoginInput,
  loginSchema,
  type PasswordChangeInput,
  passwordChangeSchema,
  type PasswordResetConfirmInput,
  passwordResetConfirmSchema,
  type PasswordResetRequestInput,
  passwordResetRequestSchema,
  type ProfileEmailUpdateInput,
  profileEmailUpdateSchema,
  type ProfileUpdateInput,
  profileUpdateSchema,
  type ProvisionedUser,
  type ProvisionUserInput,
  provisionUserSchema,
  type RegistrationInput,
  registrationSchema,
} from "@/src/modules/identity/domain/auth-schemas";
import type {
  ActiveSessionSummary,
  AuthSessionRecord,
  AuthSuccess,
  MemberRosterEntry,
  PublicProfile,
  UserProfile,
  UserProfileLabel,
  UserRecord,
  UserRole,
  VerificationCodeRecord,
} from "@/src/modules/identity/domain/auth-types";
```

Add an email lookup wrapper next to `getUserByPhone`:

```ts
async function getUserByPhone(phoneNumber: string) {
  return getAuthRepository().getUserByPhone(phoneNumber);
}

async function getUserByEmail(email: string) {
  return getAuthRepository().getUserByEmail(email);
}
```

Add the code-issuing helpers after `getSessionOrThrow` (a new issue marks any prior unused code used,
so only the latest code is redeemable; delivery reuses the existing `deliverNotification`):

```ts
type IssuedVerificationCode = {
  code: string;
  expiresAt: string;
};

async function issueVerificationCode(
  user: UserRecord,
  purpose: VerificationCodePurpose,
  destination: string,
  maxAgeSeconds: number,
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

  await repository.createVerificationCode(record);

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

/**
 * Applies an owner email change. A change clears the verified stamp — the new address is unproven —
 * and re-issues a code so the gate can be re-opened (2b §6.3). An unchanged address is a no-op write.
 */
async function applyEmailChange(user: UserRecord, email: string) {
  const changed = email !== user.email;

  if (changed) {
    user.email = email;
    user.emailVerifiedAt = undefined;
  }

  user.updatedAt = new Date().toISOString();
  await getAuthRepository().updateUser(user);

  if (changed) {
    await issueAndDeliverEmailVerification(user);
  }
}
```

Replace `createUserWithRoles` (email-first uniqueness, an optional phone, and a verified stamp for
provisioning; an unverified registration issues and delivers a code):

```ts
async function createUserWithRoles(
  parsed: RegistrationInput | ProvisionedUser,
  roles: UserRole[],
  options: { verified: boolean },
): Promise<AuthSuccess> {
  const repository = getAuthRepository();

  if (await getUserByEmail(parsed.email)) {
    throw new AuthError("A user already exists for this email address.", "AUTH_USER_EXISTS", 409);
  }

  if (parsed.phoneNumber && (await getUserByPhone(parsed.phoneNumber))) {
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
    createdAt: now,
    updatedAt: now,
    passwordUpdatedAt: now,
    passwordHash: await hash(parsed.password, PASSWORD_SALT_ROUNDS),
    ...(options.verified ? { emailVerifiedAt: now } : {}),
  };

  await repository.createUser(user);

  if (!options.verified) {
    await issueAndDeliverEmailVerification(user);
  }

  return createSessionForUser(user);
}

/** Self-service registration. Always creates a `learner` and leaves the email unverified. */
export async function registerUser(input: RegistrationInput): Promise<AuthSuccess> {
  const parsed = parseSchema(registrationSchema, input);

  return createUserWithRoles(parsed, ["learner"], { verified: false });
}

/**
 * Trusted provisioning — the only creator that accepts explicit roles and the only creator whose
 * email is verified on creation (spec §6.2, §6.3). Not exposed on any route; used by seeds and tests.
 */
export async function provisionUser(input: ProvisionUserInput): Promise<AuthSuccess> {
  const parsed = parseSchema(provisionUserSchema, input);

  return createUserWithRoles(parsed, parsed.roles, { verified: true });
}
```

Replace `loginUser` (look up by email):

```ts
export async function loginUser(input: LoginInput): Promise<AuthSuccess> {
  const parsed = parseSchema(loginSchema, input);
  const user = await getUserByEmail(parsed.email);

  if (!user) {
    await compare(parsed.password, DUMMY_PASSWORD_HASH).catch(() => false);
    throw new AuthError("Invalid email or password.", "AUTH_INVALID_CREDENTIALS", 401);
  }

  const passwordValid = await compare(parsed.password, user.passwordHash);

  if (!passwordValid) {
    throw new AuthError("Invalid email or password.", "AUTH_INVALID_CREDENTIALS", 401);
  }

  return createSessionForUser(user);
}
```

Replace `getSessionFromAccessToken` (the gate: an unproven email is refused with 403 unless the caller
opts into `allowUnverified`, which the session/refresh/logout/verify-email routes do):

```ts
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

  if (!user.emailVerifiedAt && !options?.allowUnverified) {
    throw new AuthError("Verify your email address to continue.", "AUTH_EMAIL_UNVERIFIED", 403);
  }

  return {
    user: sanitizeUser(user),
    sessionId: payload.sessionId,
  };
}
```

Add the two verification use cases after `logoutUser` (the resend request is idempotent and a no-op
once the email is proven; verify redeems the latest code and re-mints a verified session):

```ts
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
  actor: { id: string },
  input: EmailVerificationConfirmInput,
): Promise<AuthSuccess> {
  const parsed = parseSchema(emailVerificationConfirmSchema, input);
  const repository = getAuthRepository();
  const user = await repository.getUserById(actor.id);

  if (!user) {
    throw new AuthError("Authenticated user no longer exists.", "AUTH_UNAUTHORIZED", 401);
  }

  const record = await repository.getLatestVerificationCode(user.id, "email_verify");
  const codeMatches = record?.codeHash === hashOpaqueToken(parsed.code);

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

  return createSessionForUser(user);
}
```

Replace `requestPasswordReset` (look up by email and store a `password_reset` verification code):

```ts
export async function requestPasswordReset(input: PasswordResetRequestInput): Promise<PasswordResetRequestResult> {
  const parsed = parseSchema(passwordResetRequestSchema, input);
  const user = await getUserByEmail(parsed.email);

  if (!user) {
    return {
      accepted: true,
      message: PASSWORD_RESET_NEUTRAL_MESSAGE,
    };
  }

  const { code, expiresAt } = await issueVerificationCode(
    user,
    "password_reset",
    user.email,
    PASSWORD_RESET_MAX_AGE_SECONDS,
  );

  const channels = getNotificationChannels();
  const expiresInMinutes = Math.round(PASSWORD_RESET_MAX_AGE_SECONDS / 60);

  await deliverNotification(channels, {
    destination: { email: user.email, phoneNumber: user.phoneNumber },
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
```

Replace `confirmPasswordReset` (session-less: redeem the code by hash, then mark it used):

```ts
export async function confirmPasswordReset(input: PasswordResetConfirmInput) {
  const parsed = parseSchema(passwordResetConfirmSchema, input);
  const repository = getAuthRepository();
  const record = await repository.getVerificationCodeByHash(hashOpaqueToken(parsed.token), "password_reset");

  if (!record || record.usedAt || new Date(record.expiresAt).getTime() <= Date.now()) {
    throw new AuthError("Password reset code is invalid or expired.", "AUTH_RESET_INVALID", 400);
  }

  const user = await repository.getUserById(record.userId);

  if (!user) {
    throw new AuthError("Password reset code is invalid.", "AUTH_RESET_INVALID", 400);
  }

  user.passwordHash = await hash(parsed.newPassword, PASSWORD_SALT_ROUNDS);
  user.passwordUpdatedAt = new Date().toISOString();
  user.updatedAt = user.passwordUpdatedAt;
  record.usedAt = new Date().toISOString();
  await repository.updateUser(user);

  const activeSessions = await repository.listSessionsByUserId(user.id);

  await Promise.all(
    activeSessions.map(async (session) => {
      session.revokedAt = new Date().toISOString();
      await repository.updateSession(session);
    }),
  );

  await repository.updateVerificationCode(record);
}
```

Replace `setEmail` (email is required: an empty value is refused, a change re-issues a code):

```ts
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
```

Replace `updateProfile` (a present-but-empty email is refused; a present-and-changed email re-issues):

```ts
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
```

Replace the destination projection in `getNotificationDestinationById` and `toBroadcastRecipient`
(email-first, phone optional):

```ts
  return { email: user.email, phoneNumber: user.phoneNumber };
```
```ts
function toBroadcastRecipient(user: UserRecord): BroadcastRecipient {
  return { id: user.id, destination: { email: user.email, phoneNumber: user.phoneNumber } };
}
```

**`src/modules/identity/application/auth-rate-limit.ts`** — import the two email-verification windows
and add the two fail-closed scopes (the request window matches the resend cooldown, the confirm window
matches the code lifetime):

```ts
import {
  EMAIL_VERIFICATION_MAX_AGE_SECONDS,
  EMAIL_VERIFICATION_RESEND_COOLDOWN_SECONDS,
  PASSWORD_RESET_MAX_AGE_SECONDS,
} from "@/src/modules/identity/domain/auth-config";
```

```ts
  // The resend window is the cooldown itself, so a member cannot spam new codes for one address.
  emailVerifyRequest: {
    keyPrefix: "okkhor:ratelimit:auth:email-verify-request",
    limit: 5,
    windowSeconds: EMAIL_VERIFICATION_RESEND_COOLDOWN_SECONDS,
    onStoreFailure: "fail-closed",
  },
  // The short 6-digit code needs a brute-force floor; the window matches the code lifetime, so a code
  // cannot be exhausted inside its validity (`password-reset-delivery-slice.md` §7, §9).
  emailVerifyConfirm: {
    keyPrefix: "okkhor:ratelimit:auth:email-verify-confirm",
    limit: 10,
    windowSeconds: EMAIL_VERIFICATION_MAX_AGE_SECONDS,
    onStoreFailure: "fail-closed",
  },
```

### Step 4 — Run to pass

```
npx vitest run tests/unit/auth-service.test.ts tests/unit/auth-rate-limit.test.ts
```

Green. (Routes, middleware, and UI still reference the old shapes — Tasks 5–9 close those; the full
gate is Task 10.)

### Step 5 — Commit

```
feat(identity): make the auth flows email-first and add the verification use cases (2b)
```

---

## Task 5 — Edge: unverified-claim gate + `/auth/verify` matcher

Owner: `code-implementer`. Files: `middleware.ts`; rewrite `tests/integration/auth-middleware.test.ts`;
extend `tests/unit/auth-navigation.test.ts`.

Depends on: Task 1 (the required `AccessTokenClaims.emailVerified`).

### Step 1 — Write the failing test

Rewrite `tests/integration/auth-middleware.test.ts` (the default mock now carries the **required**
`emailVerified: true`; two tests cover the verification gate):

```ts
import { vi } from "vitest";
import { NextRequest } from "next/server";

import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { verifyAccessTokenEdge } from "@/src/modules/identity/domain/auth-jwt";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";

vi.mock("@/src/modules/identity/domain/auth-jwt", async () => {
  const actual = await vi.importActual<typeof import("@/src/modules/identity/domain/auth-jwt")>(
    "@/src/modules/identity/domain/auth-jwt",
  );

  return {
    ...actual,
    verifyAccessTokenEdge: vi.fn(async () => ({
      sub: "u-1",
      sessionId: "sess-1",
      phoneNumber: "+8801712345678",
      emailVerified: true,
      roles: ["learner"],
      type: "access" as const,
    })),
  };
});

import { middleware, config } from "@/middleware";

describe("auth middleware", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
  });

  it("redirects unauthenticated requests to /auth", async () => {
    const response = await middleware(new NextRequest("http://localhost/community"));

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toContain("/auth");
  });

  it("allows authenticated requests through", async () => {
    const request = new NextRequest("http://localhost/community");
    request.cookies.set(ACCESS_TOKEN_COOKIE, "mock-access-token");
    const response = await middleware(request);

    expect(response.status).toBe(200);
    expect(response.headers.get("location")).toBeNull();
  });

  it("guards the members-only category browse route at the edge", async () => {
    expect(config.matcher).toContain("/categories/:path*");

    const response = await middleware(new NextRequest("http://localhost/categories/General"));

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toContain(
      `next=${encodeURIComponent("/categories/General")}`,
    );
  });

  it("redirects an unverified member to /auth/verify with the original destination", async () => {
    vi.mocked(verifyAccessTokenEdge).mockResolvedValueOnce({
      sub: "u-1",
      sessionId: "sess-1",
      emailVerified: false,
      roles: ["learner"],
      type: "access" as const,
    });
    const request = new NextRequest("http://localhost/settings");
    request.cookies.set(ACCESS_TOKEN_COOKIE, "mock-access-token");

    const response = await middleware(request);

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toContain("/auth/verify");
    expect(response.headers.get("location")).toContain(`next=${encodeURIComponent("/settings")}`);
  });

  it("guards /auth/verify at the edge and lets an unverified member reach it without a loop", async () => {
    expect(config.matcher).toContain("/auth/verify");

    vi.mocked(verifyAccessTokenEdge).mockResolvedValueOnce({
      sub: "u-1",
      sessionId: "sess-1",
      emailVerified: false,
      roles: ["learner"],
      type: "access" as const,
    });
    const request = new NextRequest("http://localhost/auth/verify");
    request.cookies.set(ACCESS_TOKEN_COOKIE, "mock-access-token");

    expect((await middleware(request)).status).toBe(200);
  });

  it("redirects a non-admin token away from /admin", async () => {
    const request = new NextRequest("http://localhost/admin");
    request.cookies.set(ACCESS_TOKEN_COOKIE, "mock-access-token");
    const response = await middleware(request);

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toContain("/auth");
  });

  it("redirects a non-admin token away from /admin-console", async () => {
    const request = new NextRequest("http://localhost/admin-console");
    request.cookies.set(ACCESS_TOKEN_COOKIE, "mock-access-token");
    const response = await middleware(request);

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toContain("/auth");
  });

  it("admits an admin token to /admin", async () => {
    vi.mocked(verifyAccessTokenEdge).mockResolvedValueOnce({
      sub: "u-admin",
      sessionId: "sess-admin",
      phoneNumber: "+8801712345678",
      emailVerified: true,
      roles: ["admin"],
      type: "access" as const,
    });
    const request = new NextRequest("http://localhost/admin");
    request.cookies.set(ACCESS_TOKEN_COOKIE, "mock-access-token");

    expect((await middleware(request)).status).toBe(200);
  });
});
```

Extend `tests/unit/auth-navigation.test.ts` — the verify-screen loop guard (a `next` that points back
into `/auth` is refused, so a verified member can never be dead-ended on the verify screen):

```ts
  it("refuses a next that points back into the verify screen", () => {
    expect(resolveSafeNextPath("/auth/verify?next=/settings")).toBe("/home");
  });
```

### Step 2 — Run and watch it fail

```
npx vitest run tests/integration/auth-middleware.test.ts tests/unit/auth-navigation.test.ts
```

Fails: an unverified token is still allowed through (`/settings` returns 200), and `config.matcher`
does not contain `/auth/verify`.

### Step 3 — Implement

**`middleware.ts`** — gate on the unverified claim and exempt the verify screen so the redirect cannot
loop. Replace the verified-claims block (the admin-area check keeps its rule, now downstream of the
gate):

```ts
    const { pathname } = request.nextUrl;
    const isVerifyArea = pathname === "/auth/verify" || pathname.startsWith("/auth/verify/");

    // The gate: an unproven email is confined to the verify screen. The verify screen itself is
    // exempt, so the redirect cannot loop (2b §6.5).
    if (!claims.emailVerified && !isVerifyArea) {
      return redirectToVerify(request);
    }

    // The edge sees the JWT only — no revocation check. A token minted before a role grant lacks
    // `admin` for up to the 15-minute access-token TTL; the server-side gate stays authoritative.
    const isAdminArea =
      pathname === "/admin" ||
      pathname.startsWith("/admin/") ||
      pathname === "/admin-console" ||
      pathname.startsWith("/admin-console/");

    if (isAdminArea && !claims.roles.includes("admin")) {
      return redirectToAuth(request);
    }

    return NextResponse.next();
```

Add `redirectToVerify` next to `redirectToAuth`:

```ts
function redirectToVerify(request: NextRequest) {
  const url = request.nextUrl.clone();
  const verifyUrl = new URL("/auth/verify", url.origin);

  verifyUrl.searchParams.set("next", `${url.pathname}${url.search}`);

  return NextResponse.redirect(verifyUrl);
}
```

Add `/auth/verify` to `config.matcher` so the edge runs on the verify screen (`/auth` stays public and
unmatched):

```ts
export const config = {
  matcher: [
    "/api/:path*",
    "/auth/verify",
    "/home/:path*",
    "/inbox/:path*",
    "/search/:path*",
    "/community/:path*",
    "/sessions/:path*",
    "/categories/:path*",
    "/scholar-verify/:path*",
    "/studio/:path*",
    "/admin/:path*",
    "/admin-console/:path*",
    "/library/:path*",
    "/notifications/:path*",
    "/profile/:path*",
    "/settings/:path*",
    "/feedback/:path*",
    "/scholar-os/:path*",
  ],
};
```

### Step 4 — Run to pass

```
npx vitest run tests/integration/auth-middleware.test.ts tests/unit/auth-navigation.test.ts
```

Green.

### Step 5 — Commit

```
feat(identity): gate unverified sessions at the edge behind /auth/verify (2b)
```

---

## Task 6 — API: verify-email routes + allow-unverified session consumers

Owner: `code-implementer`. Files: create `app/api/auth/verify-email/route.ts` and
`app/api/auth/verify-email/confirm/route.ts`; modify `app/api/auth/session/route.ts` and
`app/api/auth/login/route.ts`; create `tests/integration/auth-email-verification.test.ts`.
(`refresh/route.ts` and `logout/route.ts` need **no** code change — neither calls the guard — but the
new integration test exercises them via the session cookie path.)

Depends on: Task 4 (`requestEmailVerification`, `verifyEmail`, the two new rate-limit scopes).

### Step 1 — Write the failing test

Create `tests/integration/auth-email-verification.test.ts`:

```ts
import { NextRequest } from "next/server";
import { vi } from "vitest";

import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";
import { resetEphemeralStoreForTesting } from "@/src/modules/platform/infrastructure/ephemeral-store";
import {
  getLastNotificationMessageForTesting,
  resetLogNotificationChannelForTesting,
} from "@/src/modules/platform/infrastructure/log-notification-channel";

import { PATCH as updateProfile } from "@/app/api/auth/profile/route";
import { POST as register } from "@/app/api/auth/register/route";
import { GET as session } from "@/app/api/auth/session/route";
import { POST as confirmVerification } from "@/app/api/auth/verify-email/confirm/route";
import { POST as requestVerification } from "@/app/api/auth/verify-email/route";

function withCookie(request: NextRequest, cookie?: string) {
  if (cookie) {
    const [name, value] = cookie.split("=");
    request.cookies.set(name, value);
  }

  return request;
}

function jsonRequest(url: string, body: unknown, cookie?: string) {
  return withCookie(
    new NextRequest(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    }),
    cookie,
  );
}

function patchRequest(url: string, body: unknown, cookie?: string) {
  return withCookie(
    new NextRequest(url, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    }),
    cookie,
  );
}

function lastDeliveredCode(): string {
  const body = getLastNotificationMessageForTesting()?.body ?? "";
  const match = body.match(/\b\d{6}\b/);

  if (!match) {
    throw new Error("No verification code was delivered.");
  }

  return match[0];
}

async function registerLearner() {
  const response = await register(
    jsonRequest("http://localhost/api/auth/register", {
      email: "member@example.com",
      displayName: "Ahsan Habib",
      password: "Okkhor2026",
      locale: "bn-BD",
    }),
  );

  const accessCookie = String(response.cookies.get(ACCESS_TOKEN_COOKIE)?.value);

  return { response, accessCookie };
}

describe("email verification routes", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetEphemeralStoreForTesting();
    resetLogNotificationChannelForTesting();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("registers email-first and lets the unverified member read their own session", async () => {
    const { response, accessCookie } = await registerLearner();

    expect(response.status).toBe(200);

    const sessionRequest = new NextRequest("http://localhost/api/auth/session");
    sessionRequest.cookies.set(ACCESS_TOKEN_COOKIE, accessCookie);
    const sessionResponse = await session(sessionRequest);
    const payload = (await sessionResponse.json()) as { user: { email: string } };

    expect(sessionResponse.status).toBe(200);
    expect(payload.user.email).toBe("member@example.com");
  });

  it("refuses a gated action for an unverified member", async () => {
    const { accessCookie } = await registerLearner();

    const response = await updateProfile(
      patchRequest("http://localhost/api/auth/profile", { displayName: "New Name" }, `${ACCESS_TOKEN_COOKIE}=${accessCookie}`),
    );

    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toMatchObject({ error: { code: "AUTH_EMAIL_UNVERIFIED" } });
  });

  it("re-sends the verification code", async () => {
    const { accessCookie } = await registerLearner();

    const response = await requestVerification(
      jsonRequest("http://localhost/api/auth/verify-email", {}, `${ACCESS_TOKEN_COOKIE}=${accessCookie}`),
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ sent: true });
  });

  it("confirms the code, re-mints cookies, and opens the gate", async () => {
    const { accessCookie } = await registerLearner();
    const code = lastDeliveredCode();

    const response = await confirmVerification(
      jsonRequest("http://localhost/api/auth/verify-email/confirm", { code }, `${ACCESS_TOKEN_COOKIE}=${accessCookie}`),
    );

    expect(response.status).toBe(200);

    const accessAfter = response.cookies.get(ACCESS_TOKEN_COOKIE)?.value;
    expect(accessAfter).toBeTruthy();

    const profileResponse = await updateProfile(
      patchRequest("http://localhost/api/auth/profile", { displayName: "New Name" }, `${ACCESS_TOKEN_COOKIE}=${String(accessAfter)}`),
    );

    expect(profileResponse.status).toBe(200);
  });

  it("rejects a wrong verification code", async () => {
    const { accessCookie } = await registerLearner();

    const response = await confirmVerification(
      jsonRequest("http://localhost/api/auth/verify-email/confirm", { code: "000000" }, `${ACCESS_TOKEN_COOKIE}=${accessCookie}`),
    );

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({ error: { code: "AUTH_VERIFICATION_INVALID" } });
  });
});
```

### Step 2 — Run and watch it fail

```
npx vitest run tests/integration/auth-email-verification.test.ts
```

Fails: the two route modules do not exist, so the imports throw.

### Step 3 — Implement

**`app/api/auth/verify-email/route.ts`** (new) — the authenticated resend. The actor is resolved with
`allowUnverified` so the gated member can reach it; the resend is rate-limited per account so the
cooldown window is per address:

```ts
import { NextRequest } from "next/server";

import { authErrorResponse, authJson } from "@/src/modules/identity/api/auth-http";
import { enforceAuthRateLimit } from "@/src/modules/identity/application/auth-rate-limit";
import {
  getSessionFromAccessToken,
  requestEmailVerification,
} from "@/src/modules/identity/application/auth-service";
import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";

export const runtime = "nodejs";

/** Resolve the acting member even while the email gate is closed (2b §6.5). */
async function resolveUnverifiedActor(request: NextRequest) {
  const accessToken = request.cookies.get(ACCESS_TOKEN_COOKIE)?.value;

  if (!accessToken) {
    throw new AuthError("Access token is required.", "AUTH_UNAUTHORIZED", 401);
  }

  return getSessionFromAccessToken(accessToken, { allowUnverified: true });
}

/**
 * Re-issues and re-delivers the member's email-verification code (2b §6.7). The account comes from
 * the session, never the body, so a caller can only re-send their own code.
 */
export async function POST(request: NextRequest) {
  try {
    const actor = await resolveUnverifiedActor(request);
    await enforceAuthRateLimit("emailVerifyRequest", actor.user.email);

    const result = await requestEmailVerification({ id: actor.user.id });

    return authJson(result);
  } catch (error) {
    return authErrorResponse(error);
  }
}
```

**`app/api/auth/verify-email/confirm/route.ts`** (new) — redeems the code and re-mints the session
cookies so the freshly-minted access token carries `emailVerified: true`:

```ts
import { NextRequest } from "next/server";

import {
  authErrorResponse,
  authJson,
  getClientIdentifier,
  setAuthCookies,
} from "@/src/modules/identity/api/auth-http";
import { enforceAuthRateLimit } from "@/src/modules/identity/application/auth-rate-limit";
import { getSessionFromAccessToken, verifyEmail } from "@/src/modules/identity/application/auth-service";
import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";

export const runtime = "nodejs";

/** Resolve the acting member even while the email gate is closed (2b §6.5). */
async function resolveUnverifiedActor(request: NextRequest) {
  const accessToken = request.cookies.get(ACCESS_TOKEN_COOKIE)?.value;

  if (!accessToken) {
    throw new AuthError("Access token is required.", "AUTH_UNAUTHORIZED", 401);
  }

  return getSessionFromAccessToken(accessToken, { allowUnverified: true });
}

/**
 * The email-verification confirm behind `POST /api/auth/verify-email/confirm` (2b §6.3, §6.7). The
 * code is brute-force limited per client; the account comes from the session.
 */
export async function POST(request: NextRequest) {
  try {
    await enforceAuthRateLimit("emailVerifyConfirm", getClientIdentifier(request));

    const actor = await resolveUnverifiedActor(request);
    const body = await request.json();
    const result = await verifyEmail({ id: actor.user.id }, body);

    const response = authJson({
      user: result.user,
      tokenMeta: {
        accessExpiresAt: result.tokens.accessExpiresAt,
        refreshExpiresAt: result.tokens.refreshExpiresAt,
      },
    });

    setAuthCookies(response, result.tokens);

    return response;
  } catch (error) {
    return authErrorResponse(error);
  }
}
```

**`app/api/auth/session/route.ts`** — the session read must succeed while the gate is closed, so the
verify screen can learn who is signed in (change the one call):

```ts
    const session = await getSessionFromAccessToken(accessToken, { allowUnverified: true });
```

**`app/api/auth/login/route.ts`** — key the per-account throttle on the email, drop the phone import:

```ts
import { NextRequest } from "next/server";

import { authErrorResponse, authJson, getClientIdentifier, setAuthCookies } from "@/src/modules/identity/api/auth-http";
import { enforceAuthRateLimit } from "@/src/modules/identity/application/auth-rate-limit";
import { loginUser } from "@/src/modules/identity/application/auth-service";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    await enforceAuthRateLimit("login", getClientIdentifier(request));

    const body = (await request.json()) as { email?: unknown };
    if (typeof body?.email === "string" && body.email.trim()) {
      await enforceAuthRateLimit("loginAccount", body.email.trim());
    }

    const result = await loginUser(body as Parameters<typeof loginUser>[0]);
    const response = authJson({
      user: result.user,
      tokenMeta: {
        accessExpiresAt: result.tokens.accessExpiresAt,
        refreshExpiresAt: result.tokens.refreshExpiresAt,
      },
    });

    setAuthCookies(response, result.tokens);

    return response;
  } catch (error) {
    return authErrorResponse(error);
  }
}
```

### Step 4 — Run to pass

```
npx vitest run tests/integration/auth-email-verification.test.ts
```

Green.

### Step 5 — Commit

```
feat(identity): add the verify-email routes and open the session endpoint to unverified members (2b)
```

---

## Task 7 — Client & UI & i18n: verify screen, email-first panel, phone-optional consumers

Owner: `code-implementer`. Files: `src/modules/identity/client/session-client.ts`,
`src/modules/identity/ui/credential-auth-panel.tsx`, `src/modules/identity/ui/email-verification-panel.tsx`
(new), `src/modules/identity/ui/protected-workspace-shell.tsx`,
`src/modules/identity/ui/email-settings-form.tsx`, `app/(okhor)/auth/page.tsx`,
`app/(okhor)/auth/verify/page.tsx` (new), `app/api/membership/membership-actor.ts`,
`app/api/payments/checkout/route.ts`, `app/api/notification-preferences.ts`,
`src/modules/experience/i18n/messages/en/identity.ts`,
`src/modules/experience/i18n/messages/bn/identity.ts`; tests `tests/unit/session-client.test.ts`,
`tests/unit/i18n.test.ts`, `tests/unit/notification-preferences.test.ts`,
`tests/integration/auth-page.test.tsx`.

Depends on: Task 4 (the verify use cases) and Task 6 (the verify routes).

### Step 1 — Write the failing tests

**`tests/unit/session-client.test.ts`** — the session payload is email-first and the two new client
helpers are exercised. Replace the mocked user block (`phoneNumber` → `email`) and add the verify
test:

```ts
import { vi } from "vitest";

import {
  confirmEmailVerification,
  ensureSession,
  getUserInitials,
  requestEmailVerification,
} from "@/src/modules/identity/client/session-client";

describe("session client", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("returns initials from display names", () => {
    expect(getUserInitials("Ahsan Habib")).toBe("AH");
    expect(getUserInitials("Okkhor")).toBe("O");
  });

  it("refreshes and retries session lookup when the first request fails", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            error: { message: "expired" },
          }),
          { status: 401 },
        ),
      )
      .mockResolvedValueOnce(new Response("{}", { status: 200 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            user: {
              id: "u-1",
              email: "member@example.com",
              displayName: "Ahsan Habib",
              locale: "bn-BD",
              roles: ["learner"],
              createdAt: "2026-07-18T00:00:00.000Z",
              updatedAt: "2026-07-18T00:00:00.000Z",
              passwordUpdatedAt: "2026-07-18T00:00:00.000Z",
            },
            sessionId: "sess-1",
          }),
          { status: 200 },
        ),
      );

    vi.stubGlobal("fetch", fetchMock);

    const session = await ensureSession();

    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      "/api/auth/refresh",
      expect.objectContaining({
        method: "POST",
      }),
    );
    expect(session.user.email).toBe("member@example.com");
  });

  it("resends the verification code and confirms it through the verify-email endpoints", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ sent: true }), { status: 200 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ user: { id: "u-1" }, tokenMeta: {} }), { status: 200 }),
      );
    vi.stubGlobal("fetch", fetchMock);

    await expect(requestEmailVerification()).resolves.toEqual({ sent: true });
    expect((await confirmEmailVerification("123456")).id).toBe("u-1");

    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      "/api/auth/verify-email",
      expect.objectContaining({ method: "POST" }),
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      "/api/auth/verify-email/confirm",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ code: "123456" }),
      }),
    );
  });
});
```

**`tests/unit/i18n.test.ts`** — add the verification-screen copy assertion (the exhaustive and
key-set tests already cover the new keys once they exist):

```ts
  it("ships the email-verification screen copy", () => {
    expect(t("en", "identity.verify.title").length).toBeGreaterThan(0);
    expect(t("en", "identity.verify.fieldCode").length).toBeGreaterThan(0);
  });
```

**`tests/unit/notification-preferences.test.ts`** — the destination is now email-first and dropping
the email must leave no residual `email` key. Replace the destination block and the "drops the email
contact point" test, and add an email-only case:

```ts
const destination: NotificationDestination = {
  email: "member@example.com",
  phoneNumber: "+8801712345678",
};
```

```ts
  it("drops the email contact point when the member's email dispatch is off", async () => {
    await savePreferences("u-muted-email", { emailDispatch: false });

    const delivery = await resolveNotificationDelivery("u-muted-email", destination);

    expect(delivery.deliver).toBe(true);
    expect(delivery.destination).toEqual({ phoneNumber: destination.phoneNumber });
    expect(delivery.destination?.email).toBeUndefined();
  });

  it("leaves an email-only destination with no contact point when email dispatch is off", async () => {
    await savePreferences("u-email-only", { emailDispatch: false });

    const emailOnly: NotificationDestination = { email: "member@example.com" };

    expect(await resolveNotificationDelivery("u-email-only", emailOnly)).toEqual({
      deliver: true,
      destination: {},
    });
  });
```

The remaining tests (`leaves a destination without an email untouched`, `keeps delivery when no
destination`, `fails open and logs…`) are unchanged.

**`tests/integration/auth-page.test.tsx`** — the mocked session payload is email-first, and the
registration email is now required (not optional). Replace the payload `phoneNumber` line with
`email`, and replace the registration test:

```ts
              email: "member@example.com",
```

```tsx
  it("captures a required email on the registration form", async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error("No active session"));
    vi.stubGlobal("fetch", fetchMock);

    await renderServer(AuthPage());

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    fireEvent.click(screen.getByRole("tab", { name: "Register" }));

    const emailInput = screen.getByLabelText(/^Email address$/i);
    expect(emailInput).toBeInTheDocument();
    expect(emailInput).toBeRequired();
  });
```

The reset-code guidance test is unchanged.

### Step 2 — Run and watch it fail

```
npx vitest run tests/unit/session-client.test.ts tests/unit/i18n.test.ts tests/unit/notification-preferences.test.ts tests/integration/auth-page.test.tsx
```

Fails: `requestEmailVerification`/`confirmEmailVerification` are not exported, the `identity.verify.*`
keys do not resolve, the registration form still labels its email field "Email (optional)", and the
notification gate still writes an explicit `email: undefined` key.

### Step 3 — Implement

**`src/modules/identity/client/session-client.ts`** — add a POST helper and the two verify calls
(replace the file's `logoutSession`/`getUserInitials` region by inserting the helper before
`fetchSession`, then the two exports after `logoutSession`):

```ts
async function postAuthJson<T>(url: string, body?: unknown): Promise<T> {
  const response = await fetch(url, {
    method: "POST",
    credentials: "include",
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  if (!response.ok) {
    const payload = await parseJson<ApiErrorShape>(response).catch(() => undefined);
    throw new Error(payload?.error?.message || "Authentication request failed.");
  }

  return parseJson<T>(response);
}
```

```ts
export async function requestEmailVerification(): Promise<{ sent: boolean }> {
  return postAuthJson<{ sent: boolean }>("/api/auth/verify-email");
}

export async function confirmEmailVerification(code: string): Promise<UserProfile> {
  const payload = await postAuthJson<{ user: UserProfile }>("/api/auth/verify-email/confirm", { code });

  return payload.user;
}
```

**`src/modules/identity/ui/credential-auth-panel.tsx`** — email-first. Replace the two identifier
label fields in `CredentialAuthPanelLabels`:

```ts
  fieldEmail: string;
  fieldDisplayName: string;
  fieldPhoneOptional: string;
```

Replace the identifier state so email is the primary field with a dev default and the phone becomes
an optional field:

```ts
  const [email, setEmail] = useState(initialPhoneNumber || (isProd ? "" : "member@example.com"));
  const [displayName, setDisplayName] = useState(isProd ? "" : "Ahsan Habib");
  const [phoneNumber, setPhoneNumber] = useState(isProd ? "" : "01712345678");
```

Replace the login request body:

```ts
      await postJson("/api/auth/login", { email, password }, labels.requestFailed);
```

Replace the register request body (the phone is now optional, so it is omitted when blank):

```ts
      await postJson(
        "/api/auth/register",
        {
          email,
          displayName,
          password,
          locale: "bn-BD",
          roles: ["learner"],
          phoneNumber: phoneNumber.trim() || undefined,
        },
        labels.requestFailed,
      );
```

Replace the reset-request body:

```ts
      const payload = (await postJson(
        "/api/auth/password-reset/request",
        { email },
        labels.requestFailed,
      )) as {
        resetTokenPreview?: string;
        message?: string;
      };
```

Replace the session-card contact line (`user.phoneNumber` → `user.email`):

```tsx
              {activeSession.user.email} · {activeSession.user.roles.join(", ")}
```

Replace the login form's first field (phone → required email):

```tsx
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-on-surface-variant" htmlFor="credential-email">
              {labels.fieldEmail}
            </label>
            <input
              autoComplete="email"
              className={INPUT_CLASSES}
              id="credential-email"
              name="credential-email"
              onChange={(event) => setEmail(event.target.value)}
              required
              type="email"
              value={email}
            />
          </div>
```

Replace the register form's first two fields (phone-first + optional-email → required email, then
display name, then optional phone):

```tsx
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-on-surface-variant" htmlFor="register-email">
              {labels.fieldEmail}
            </label>
            <input
              autoComplete="email"
              className={INPUT_CLASSES}
              id="register-email"
              name="register-email"
              onChange={(event) => setEmail(event.target.value)}
              required
              type="email"
              value={email}
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-on-surface-variant" htmlFor="display-name">
              {labels.fieldDisplayName}
            </label>
            <input
              className={INPUT_CLASSES}
              id="display-name"
              name="display-name"
              onChange={(event) => setDisplayName(event.target.value)}
              value={displayName}
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-on-surface-variant" htmlFor="register-phone">
              {labels.fieldPhoneOptional}
            </label>
            <input
              autoComplete="tel"
              className={INPUT_CLASSES}
              id="register-phone"
              name="register-phone"
              onChange={(event) => setPhoneNumber(event.target.value)}
              value={phoneNumber}
            />
          </div>
```

Replace the reset form's identifier field (phone → required email):

```tsx
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-on-surface-variant" htmlFor="reset-email">
              {labels.fieldEmail}
            </label>
            <input
              autoComplete="email"
              className={INPUT_CLASSES}
              id="reset-email"
              name="reset-email"
              onChange={(event) => setEmail(event.target.value)}
              required
              type="email"
              value={email}
            />
          </div>
```

**`src/modules/identity/ui/email-verification-panel.tsx`** (new) — the calm single-column
proof-of-ownership island (`2b` spec §6.6): autofocus on mount, explicit submit only, a 60-second
resend cooldown that counts down, and a sign-out escape.

```tsx
"use client";

import React, { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

import {
  confirmEmailVerification,
  logoutSession,
  requestEmailVerification,
} from "@/src/modules/identity/client/session-client";
import { EMAIL_VERIFICATION_RESEND_COOLDOWN_SECONDS } from "@/src/modules/identity/domain/auth-config";

const INPUT_CLASSES =
  "w-full px-4 py-3 rounded-xl bg-surface-container-low border border-outline-variant/35 text-center text-lg tracking-[0.4em] text-on-surface focus:outline-none focus:border-primary";
const PRIMARY_BUTTON_CLASSES =
  "w-full py-3 rounded-xl bg-gradient-to-br from-primary to-primary-container text-on-primary text-sm font-bold shadow-lg shadow-primary/20 hover:opacity-95 transition-opacity disabled:opacity-50";
const SECONDARY_BUTTON_CLASSES =
  "w-full py-2.5 rounded-xl bg-surface-container-high border border-outline-variant/35 text-xs font-bold text-on-surface hover:bg-surface-container-highest transition-colors disabled:opacity-50";

/** The localized copy the verify-email island needs, resolved server-side (`ADR-002`). */
export type EmailVerificationPanelLabels = {
  fieldCode: string;
  submit: string;
  submitting: string;
  resend: string;
  resendIn: string;
  resent: string;
  invalid: string;
  requestFailed: string;
  signOut: string;
};

/**
 * The proof-of-ownership island on `/auth/verify` (`2b` §6.6). It only submits on an explicit press
 * of the button — never on the sixth digit — and the resend control stays disabled until the
 * sixty-second cooldown elapses, so a member cannot spam codes for one address.
 */
export function EmailVerificationPanel({
  nextPath,
  labels,
}: {
  nextPath: string;
  labels: EmailVerificationPanelLabels;
}) {
  const router = useRouter();
  const codeInputRef = useRef<HTMLInputElement>(null);
  const [code, setCode] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(EMAIL_VERIFICATION_RESEND_COOLDOWN_SECONDS);
  const [statusTone, setStatusTone] = useState<"neutral" | "success" | "error">("neutral");
  const [statusMessage, setStatusMessage] = useState("");

  useEffect(() => {
    codeInputRef.current?.focus();
  }, []);

  useEffect(() => {
    if (secondsLeft <= 0) {
      return;
    }

    const timer = setInterval(() => {
      setSecondsLeft((value) => (value <= 1 ? 0 : value - 1));
    }, 1000);

    return () => clearInterval(timer);
  }, [secondsLeft]);

  async function handleSubmit() {
    setSubmitting(true);

    try {
      await confirmEmailVerification(code.trim());
      router.replace(nextPath);
      router.refresh();
    } catch (error) {
      setStatusTone("error");
      setStatusMessage(error instanceof Error ? error.message : labels.invalid);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleResend() {
    setResending(true);

    try {
      await requestEmailVerification();
      setSecondsLeft(EMAIL_VERIFICATION_RESEND_COOLDOWN_SECONDS);
      setStatusTone("success");
      setStatusMessage(labels.resent);
    } catch (error) {
      setStatusTone("error");
      setStatusMessage(error instanceof Error ? error.message : labels.requestFailed);
    } finally {
      setResending(false);
    }
  }

  async function handleSignOut() {
    await logoutSession();
    router.replace("/auth");
    router.refresh();
  }

  const statusToneClass =
    statusTone === "error"
      ? "text-error"
      : statusTone === "success"
        ? "text-primary"
        : "text-on-surface-variant";

  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        void handleSubmit();
      }}
    >
      <div className="space-y-1.5">
        <label className="text-xs font-semibold text-on-surface-variant" htmlFor="verification-code">
          {labels.fieldCode}
        </label>
        <input
          autoComplete="one-time-code"
          className={INPUT_CLASSES}
          id="verification-code"
          inputMode="numeric"
          maxLength={6}
          name="verification-code"
          onChange={(event) => setCode(event.target.value.replace(/\D/g, ""))}
          ref={codeInputRef}
          value={code}
        />
      </div>

      {statusMessage ? (
        <p
          className={`text-xs leading-relaxed ${statusToneClass}`}
          role={statusTone === "error" ? "alert" : "status"}
        >
          {statusMessage}
        </p>
      ) : null}

      <button className={PRIMARY_BUTTON_CLASSES} disabled={submitting || code.length !== 6} type="submit">
        {submitting ? labels.submitting : labels.submit}
      </button>

      <button
        className={SECONDARY_BUTTON_CLASSES}
        disabled={resending || secondsLeft > 0}
        onClick={handleResend}
        type="button"
      >
        {secondsLeft > 0 ? labels.resendIn.replace("{seconds}", String(secondsLeft)) : labels.resend}
      </button>

      <p className="text-center text-xs text-on-surface-variant">
        <button className="font-bold text-primary hover:underline" onClick={handleSignOut} type="button">
          {labels.signOut}
        </button>
      </p>
    </form>
  );
}
```

**`app/(okhor)/auth/verify/page.tsx`** (new) — the server component. It resolves the session with
`allowUnverified` (the default gate would otherwise bounce the very member it must serve), redirects
a verified member onward, masks the address, and shares the `(okhor)` header/footer.

```tsx
import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import React from "react";

import { getSessionFromAccessToken } from "@/src/modules/identity/application/auth-service";
import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { resolveSafeNextPath } from "@/src/modules/identity/domain/auth-navigation";
import {
  EmailVerificationPanel,
  type EmailVerificationPanelLabels,
} from "@/src/modules/identity/ui/email-verification-panel";
import { t } from "@/src/modules/experience/i18n";

import { getLocale } from "../../../i18n";

export const metadata: Metadata = {
  title: "Verify Email | Okkhor",
};

function maskEmail(email: string): string {
  const [local, domain] = email.split("@");

  if (!domain) {
    return email;
  }

  return `${local.slice(0, 1)}${"•".repeat(Math.max(local.length - 1, 1))}@${domain}`;
}

/** Resolve the acting member even while the email gate is closed (`2b` §6.5). */
async function resolveVerifyViewer() {
  const accessToken = (await cookies()).get(ACCESS_TOKEN_COOKIE)?.value;

  if (!accessToken) {
    return undefined;
  }

  try {
    return await getSessionFromAccessToken(accessToken, { allowUnverified: true });
  } catch {
    return undefined;
  }
}

/**
 * The proof-of-ownership screen (`2b` §6.6): a calm single-column code entry inside the `(okhor)`
 * shell. No session → `/auth`; an already-verified member → straight to their destination.
 */
export default async function VerifyEmailPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const locale = await getLocale();
  const viewer = await resolveVerifyViewer();

  if (!viewer) {
    redirect("/auth?next=/auth/verify");
  }

  const params = await searchParams;

  if (viewer.user.emailVerifiedAt) {
    redirect(resolveSafeNextPath(params.next));
  }

  const verificationLabels: EmailVerificationPanelLabels = {
    fieldCode: t(locale, "identity.verify.fieldCode"),
    submit: t(locale, "identity.verify.submit"),
    submitting: t(locale, "identity.verify.submitting"),
    resend: t(locale, "identity.verify.resend"),
    resendIn: t(locale, "identity.verify.resendIn"),
    resent: t(locale, "identity.verify.resent"),
    invalid: t(locale, "identity.verify.invalid"),
    requestFailed: t(locale, "identity.verify.requestFailed"),
    signOut: t(locale, "identity.verify.signOut"),
  };

  return (
    <div className="okhor-shell min-h-screen bg-surface text-on-surface flex flex-col justify-between editorial-grid">
      <header className="h-16 px-6 lg:px-12 flex items-center justify-between border-b border-outline-variant/20 bg-surface/80 backdrop-blur-md">
        <Link
          href="/"
          className="text-2xl font-extrabold font-headline tracking-tight text-on-surface"
        >
          Okkhor
        </Link>
        <div className="flex items-center gap-4">
          <Link
            href="/"
            className="text-xs font-semibold text-on-surface-variant hover:text-on-surface transition-colors"
          >
            {t(locale, "identity.auth.landingLink")}
          </Link>
          <span className="px-3 py-1.5 rounded-lg bg-surface-container-high border border-outline-variant/30 text-xs font-bold flex items-center gap-1.5">
            <span className="material-symbols-outlined text-base text-primary">language</span>
            {t(locale, "identity.auth.language")}
          </span>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-12">
        <section className="w-full max-w-md p-8 sm:p-10 space-y-6">
          <div>
            <h1 className="font-headline font-extrabold text-2xl sm:text-3xl text-on-surface">
              {t(locale, "identity.verify.title")}
            </h1>
            <p className="text-xs text-on-surface-variant mt-1">
              {t(locale, "identity.verify.lead").replace("{email}", maskEmail(viewer.user.email))}
            </p>
          </div>

          <EmailVerificationPanel
            labels={verificationLabels}
            nextPath={resolveSafeNextPath(params.next)}
          />
        </section>
      </main>

      <footer className="py-5 px-6 text-center text-[11px] text-outline">
        {t(locale, "identity.auth.federatedNote")}
      </footer>
    </div>
  );
}
```

**`app/(okhor)/auth/page.tsx`** — swap the two identifier labels on the server-resolved label bag:

```ts
    fieldEmail: t(locale, "identity.credential.fieldEmail"),
    fieldDisplayName: t(locale, "identity.credential.fieldDisplayName"),
    fieldPhoneOptional: t(locale, "identity.credential.fieldPhoneOptional"),
```

**`src/modules/identity/ui/protected-workspace-shell.tsx`** — show the account email in the session
banner:

```tsx
              {session.user.email} · {sessionRoleLabel} · Session {session.sessionId.slice(0, 8)}
```

**`src/modules/identity/ui/email-settings-form.tsx`** — the account email can no longer be cleared, so
the success branch always reports the saved state (the `cleared` label stays declared for the label
contract but is no longer reachable):

```ts
      const savedEmail = payload.user?.email ?? "";
      setEmail(savedEmail);
      setStatusTone("success");
      setStatusMessage(labels.saved);
```

**`app/api/membership/membership-actor.ts`** — the actor carries the email (the phone is now
optional):

```ts
export type MembershipActorContext = {
  id: string;
  displayName: string;
  email: string;
  phoneNumber?: string;
};
```

```ts
  return {
    id: session.user.id,
    displayName: session.user.displayName,
    email: session.user.email,
    phoneNumber: session.user.phoneNumber,
  };
```

**`app/api/payments/checkout/route.ts`** — the gateway customer is email-first; the phone stays a
required field on the provider contract, so a member without one sends an empty string:

```ts
      customer: { name: actor.displayName, email: actor.email, phone: actor.phoneNumber ?? "" },
```

**`app/api/notification-preferences.ts`** — drop the email contact point without leaving an explicit
`undefined` key, so an email-only destination simply falls through to no contact point:

```ts
  if (!preferences.emailDispatch && destination?.email) {
    const rest = { ...destination };
    delete rest.email;

    return { deliver: true, destination: rest };
  }
```

**`src/modules/experience/i18n/messages/en/identity.ts`** — email-first credential copy, the two
relabelled fields, and the new `identity.verify.*` block.

```ts
  "identity.auth.federatedUnavailable":
    "Federated sign-in isn't enabled for this workspace yet. Use your email and password.",
```

```ts
  "identity.credential.statusInitial": "Use your email address plus password for the backend-authenticated path.",
```

```ts
  "identity.credential.resetSent":
    "If the account exists, we sent a 6-digit code to the email address on file. Enter it below with a new password.",
```

```ts
  "identity.credential.fieldEmail": "Email address",
  "identity.credential.fieldDisplayName": "Display name",
  "identity.credential.fieldPhoneOptional": "Phone number (optional)",
```

```ts
  // app/(okhor)/auth/verify/page.tsx + email-verification-panel.tsx — the proof-of-ownership screen.
  "identity.verify.title": "Verify your email",
  "identity.verify.lead": "We sent a 6-digit code to {email}. Enter it to unlock your account.",
  "identity.verify.fieldCode": "Verification code",
  "identity.verify.submit": "Verify email",
  "identity.verify.submitting": "Verifying...",
  "identity.verify.resend": "Resend code",
  "identity.verify.resendIn": "Resend in {seconds}s",
  "identity.verify.resent": "A new code is on its way.",
  "identity.verify.invalid": "That code is incorrect or has expired.",
  "identity.verify.requestFailed": "Could not send the code. Please try again.",
  "identity.verify.signOut": "Sign out and start over",
```

**`src/modules/experience/i18n/messages/bn/identity.ts`** — the same keys, kept in parity (the `bn`
map is typed `Record<IdentityKey, string>`, so the compiler enforces it).

```ts
  "identity.auth.federatedUnavailable":
    "এই ওয়ার্কস্পেসে ফেডারেটেড সাইন-ইন এখনো চালু হয়নি। আপনার ইমেইল ও পাসওয়ার্ড ব্যবহার করুন।",
```

```ts
  "identity.credential.statusInitial": "ব্যাকএন্ড-প্রমাণিত পথের জন্য ইমেইল ঠিকানা ও পাসওয়ার্ড ব্যবহার করুন।",
```

```ts
  "identity.credential.resetSent":
    "অ্যাকাউন্টটি থাকলে, নথিভুক্ত ইমেইল ঠিকানায় আমরা একটি ৬ সংখ্যার কোড পাঠিয়েছি। নিচে নতুন পাসওয়ার্ডের সাথে এটি লিখুন।",
```

```ts
  "identity.credential.fieldEmail": "ইমেইল ঠিকানা",
  "identity.credential.fieldDisplayName": "প্রদর্শিত নাম",
  "identity.credential.fieldPhoneOptional": "ফোন নম্বর (ঐচ্ছিক)",
```

```ts
  // app/(okhor)/auth/verify/page.tsx + email-verification-panel.tsx — the proof-of-ownership screen.
  "identity.verify.title": "আপনার ইমেইল যাচাই করুন",
  "identity.verify.lead": "আমরা {email}-এ একটি ৬ সংখ্যার কোড পাঠিয়েছি। আপনার অ্যাকাউন্ট খুলতে এটি লিখুন।",
  "identity.verify.fieldCode": "যাচাইকরণ কোড",
  "identity.verify.submit": "ইমেইল যাচাই করুন",
  "identity.verify.submitting": "যাচাই হচ্ছে...",
  "identity.verify.resend": "কোড পুনরায় পাঠান",
  "identity.verify.resendIn": "{seconds} সেকেন্ডে পুনরায় পাঠান",
  "identity.verify.resent": "একটি নতুন কোড পাঠানো হয়েছে।",
  "identity.verify.invalid": "কোডটি ভুল বা মেয়াদোত্তীর্ণ।",
  "identity.verify.requestFailed": "কোড পাঠানো যায়নি। আবার চেষ্টা করুন।",
  "identity.verify.signOut": "সাইন আউট করে আবার শুরু করুন",
```

### Step 4 — Run to pass

```
npx vitest run tests/unit/session-client.test.ts tests/unit/i18n.test.ts tests/unit/notification-preferences.test.ts tests/integration/auth-page.test.tsx
```

Green. (Remaining email-first fixtures under `tests/` are Task 9; the full gate is Task 10.)

### Step 5 — Commit

```
feat(identity): add the verify screen and make the credential surfaces email-first (2b)
```

---

## Task 8 — Data: migration, demo seed, Postgres verifier

Owner: `code-implementer`. Files: `migrations/20261204120000_identity_email_first.cjs` (new),
`scripts/seed-demo.ts`, `scripts/verify-postgres-auth.ts`.

Depends on: Task 1 (the `auth_verification_codes` shape and `email_verified_at`).

### Step 1 — Write the failing check

**`scripts/verify-postgres-auth.ts`** — swap the retired reset table for the verification-code table
in `EXPECTED_TABLES`:

```ts
const EXPECTED_TABLES = [
  "schema_migrations",
  "auth_users",
  "auth_sessions",
  "auth_verification_codes",
  "content_items",
  "scholar_verifications",
  "community_threads",
  "community_replies",
  "community_reports",
  "community_thread_votes",
  "community_thread_saves",
  "saved_items",
  "notifications",
  "journal_club_sessions",
  "session_rsvps",
  "media_batches",
  "media_assets",
  "member_preferences",
  "feedback_submissions",
  "curriculum_units",
  "revenue_entries",
  "video_productions",
  "announcements",
  "operational_calendar_events",
  "operational_calendar_actions",
  "admin_tasks",
  "episodes",
  "episode_caption_tracks",
  "episode_publishers",
  "memberships",
  "membership_payments",
  "watch_progress",
  "scholar_waitlist",
] as const;
```

Replace the body of `verifyCrudAndTransactions` so the insert is email-first and the code row lands
in `auth_verification_codes`:

```ts
async function verifyCrudAndTransactions(pool: Pool) {
  const verificationId = `verify-${randomUUID()}`;
  const email = `verify-${randomUUID()}@example.com`;
  const phoneNumber = `+88019${Date.now().toString().slice(-8)}`;
  const sessionId = `session-${randomUUID()}`;
  const codeId = `code-${randomUUID()}`;
  const now = new Date().toISOString();
  const later = new Date(Date.now() + 15 * 60 * 1000).toISOString();

  try {
    await pool.query(
      `
        INSERT INTO auth_users (
          id, email, email_verified_at, phone_number, display_name, locale, roles,
          created_at, updated_at, password_updated_at, password_hash
        ) VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9, $10, $11)
      `,
      [verificationId, email, now, phoneNumber, "Verification User", "en-BD", JSON.stringify(["learner"]), now, now, now, "hash"],
    );

    const insertedUser = await pool.query<{ id: string; email: string }>(
      "SELECT id, email FROM auth_users WHERE id = $1",
      [verificationId],
    );

    if (insertedUser.rowCount !== 1) {
      throw new Error("Auth user insert/read verification failed.");
    }

    await pool.query(
      `
        INSERT INTO auth_sessions (
          id, user_id, refresh_token_hash, created_at, expires_at
        ) VALUES ($1, $2, $3, $4, $5)
      `,
      [sessionId, verificationId, "refresh-hash", now, later],
    );

    await pool.query(
      `
        INSERT INTO auth_verification_codes (
          id, user_id, purpose, destination, code_hash, created_at, expires_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7)
      `,
      [codeId, verificationId, "password_reset", email, "code-hash", now, later],
    );

    const client = await pool.connect();

    try {
      await client.query("BEGIN");
      await client.query("UPDATE auth_users SET display_name = $2, updated_at = $3 WHERE id = $1", [
        verificationId,
        "Verification User Updated",
        later,
      ]);

      const insideTransaction = await client.query<{ display_name: string }>(
        "SELECT display_name FROM auth_users WHERE id = $1",
        [verificationId],
      );

      if (insideTransaction.rows[0]?.display_name !== "Verification User Updated") {
        throw new Error("Transactional update visibility check failed.");
      }

      await client.query("ROLLBACK");
    } finally {
      client.release();
    }

    const afterRollback = await pool.query<{ display_name: string }>("SELECT display_name FROM auth_users WHERE id = $1", [
      verificationId,
    ]);

    if (afterRollback.rows[0]?.display_name !== "Verification User") {
      throw new Error("Transaction rollback verification failed.");
    }
  } finally {
    await pool.query("DELETE FROM auth_verification_codes WHERE id = $1", [codeId]);
    await pool.query("DELETE FROM auth_sessions WHERE id = $1", [sessionId]);
    await pool.query("DELETE FROM auth_users WHERE id = $1", [verificationId]);
  }
}
```

**`scripts/seed-demo.ts`** — re-key the demo users on `email` and stamp them verified:

```ts
    const res = await pool.query<{ id: string }>(
      `INSERT INTO auth_users (
         id, email, email_verified_at, phone_number, display_name, locale, roles,
         created_at, updated_at, password_updated_at, password_hash
       ) VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $8, $8, $9)
       ON CONFLICT (email) DO UPDATE SET
         phone_number = EXCLUDED.phone_number,
         display_name = EXCLUDED.display_name,
         locale = EXCLUDED.locale,
         roles = EXCLUDED.roles,
         updated_at = EXCLUDED.updated_at
       RETURNING id`,
      [
        user.id,
        user.email,
        now,
        user.phoneNumber,
        user.displayName,
        user.locale,
        JSON.stringify(user.roles),
        now,
        passwordHash,
      ],
    );
```

### Step 2 — Run and watch it fail

```
npm run db:migrate
npm run db:verify:postgres
```

`db:migrate` is a no-op at this point (the 2b migration is not written yet), so the verifier fails:
`Required tables not found (auth_verification_codes)`.

### Step 3 — Implement

**`migrations/20261204120000_identity_email_first.cjs`** (new):

```js
/* eslint-disable camelcase */

// SP2 sub-phase 2b (finding L10, email half): the account becomes email-first. `auth_users.email`
// becomes the required, unique identifier; `phone_number` becomes an optional, partially-indexed
// contact; both gain a verification timestamp. Password resets fold into one generalized
// `auth_verification_codes` table, replacing the now-retired `auth_password_resets`.

exports.shorthands = undefined;

exports.up = (pgm) => {
  // 1. Verification timestamps.
  pgm.addColumn("auth_users", {
    email_verified_at: { type: "text" },
    phone_verified_at: { type: "text" },
  });

  // 2. Backfill a stable placeholder for any row that predates the email column, then make email
  //    the required, unique identifier.
  pgm.sql(`
    UPDATE public."auth_users"
    SET email = 'legacy+' || id || '@migrated.okkhor.local'
    WHERE email IS NULL OR btrim(email) = '';
  `);
  pgm.sql(`ALTER TABLE public."auth_users" ALTER COLUMN email SET NOT NULL;`);
  pgm.sql(`ALTER TABLE public."auth_users" ADD CONSTRAINT "auth_users_email_key" UNIQUE (email);`);

  // 3. phone_number becomes optional, keeping uniqueness for the rows that set it. Postgres treats
  //    NULLs as distinct, so a partial unique index is the correct shape.
  pgm.sql(`ALTER TABLE public."auth_users" ALTER COLUMN phone_number DROP NOT NULL;`);
  pgm.sql(`ALTER TABLE public."auth_users" DROP CONSTRAINT IF EXISTS "auth_users_phone_number_key";`);
  pgm.sql(`
    CREATE UNIQUE INDEX "auth_users_phone_number_key"
      ON public."auth_users" ("phone_number")
      WHERE "phone_number" IS NOT NULL;
  `);

  // 4. Grandfather the pre-2b accounts: an address that already existed is considered proven.
  pgm.sql(`
    UPDATE public."auth_users"
    SET email_verified_at = COALESCE(email_verified_at, created_at)
    WHERE email_verified_at IS NULL;
  `);

  // 5. The generalized verification-code store.
  pgm.createTable("auth_verification_codes", {
    id: { type: "text", primaryKey: true },
    user_id: {
      type: "text",
      notNull: true,
      references: "auth_users(id)",
      onDelete: "CASCADE",
    },
    purpose: { type: "text", notNull: true },
    destination: { type: "text", notNull: true },
    code_hash: { type: "text", notNull: true },
    created_at: { type: "text", notNull: true },
    expires_at: { type: "text", notNull: true },
    used_at: { type: "text" },
  });

  pgm.createIndex("auth_verification_codes", ["user_id", "purpose"], {
    name: "auth_verification_codes_user_purpose_idx",
  });
  pgm.createIndex("auth_verification_codes", "code_hash", {
    name: "auth_verification_codes_code_hash_idx",
  });

  pgm.sql(`DROP TABLE IF EXISTS public."auth_password_resets";`);

  // 6. Least-privilege + RLS housekeeping for the new table, mirroring 20261203140000 /
  //    20261203160000 / 20261203170000 / 20261203230000.
  pgm.sql(`
    DO $$
    BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'okkhor_app') THEN
        CREATE ROLE okkhor_app LOGIN NOBYPASSRLS;
      END IF;
    END $$;
  `);
  pgm.sql(`GRANT SELECT, INSERT, UPDATE, DELETE ON public."auth_verification_codes" TO okkhor_app;`);
  pgm.sql(`ALTER TABLE public."auth_verification_codes" ENABLE ROW LEVEL SECURITY;`);
  pgm.sql(`
    CREATE POLICY "auth_verification_codes_app_all"
      ON public."auth_verification_codes"
      AS PERMISSIVE FOR ALL TO okkhor_app
      USING (true) WITH CHECK (true);
  `);
};

exports.down = (pgm) => {
  // Reverse the verification-code surface.
  pgm.sql(`DROP POLICY IF EXISTS "auth_verification_codes_app_all" ON public."auth_verification_codes";`);
  pgm.sql(`DROP INDEX IF EXISTS public."auth_verification_codes_code_hash_idx";`);
  pgm.sql(`DROP INDEX IF EXISTS public."auth_verification_codes_user_purpose_idx";`);
  pgm.dropTable("auth_verification_codes");

  // Restore the retired password-reset table (structure only; its data is unrecoverable).
  pgm.createTable("auth_password_resets", {
    id: { type: "text", primaryKey: true },
    user_id: {
      type: "text",
      notNull: true,
      references: "auth_users(id)",
      onDelete: "CASCADE",
    },
    token_hash: { type: "text", notNull: true, unique: true },
    created_at: { type: "text", notNull: true },
    expires_at: { type: "text", notNull: true },
    used_at: { type: "text" },
  });
  pgm.sql(`ALTER TABLE public."auth_password_resets" ENABLE ROW LEVEL SECURITY;`);
  pgm.sql(`GRANT SELECT, INSERT, UPDATE, DELETE ON public."auth_password_resets" TO okkhor_app;`);
  pgm.sql(`
    CREATE POLICY "auth_password_resets_app_all"
      ON public."auth_password_resets"
      AS PERMISSIVE FOR ALL TO okkhor_app
      USING (true) WITH CHECK (true);
  `);

  // Restore the phone NOT NULL + full unique constraint and drop the email requirement.
  pgm.sql(`DROP INDEX IF EXISTS public."auth_users_phone_number_key";`);
  pgm.sql(`UPDATE public."auth_users" SET phone_number = '+8801000' || substr(md5(id), 1, 8) WHERE phone_number IS NULL;`);
  pgm.sql(`ALTER TABLE public."auth_users" ADD CONSTRAINT "auth_users_phone_number_key" UNIQUE ("phone_number");`);
  pgm.sql(`ALTER TABLE public."auth_users" ALTER COLUMN phone_number SET NOT NULL;`);
  pgm.sql(`ALTER TABLE public."auth_users" DROP CONSTRAINT IF EXISTS "auth_users_email_key";`);
  pgm.sql(`ALTER TABLE public."auth_users" ALTER COLUMN email DROP NOT NULL;`);
  pgm.dropColumn("auth_users", ["email_verified_at", "phone_verified_at"]);
};
```

### Step 4 — Run to pass

Ensure the local Postgres is up (`docker compose up -d okkhor-postgres`), then:

```
npm run db:migrate
npm run db:verify:postgres
npm run db:seed-demo
npm run db:migrate:redo
npm run db:verify:postgres
```

Expected: the migration applies, verification reports `PostgreSQL full-link verification passed.`, the
demo seed refreshes the four demo users (now keyed by email), `redo` exercises the full `down`
migration safely, and the second verification still passes.

### Step 5 — Commit

```
feat(identity): migrate the account to email-first and fold resets into verification codes (2b)
```

---

## Task 9 — Test-suite migration: remaining email-first fixtures

Owner: `code-implementer`. Files: `tests/unit/auth-registration.test.ts`,
`tests/unit/security.test.ts`, `tests/unit/security-hardening.test.ts`,
`tests/integration/auth-routes.test.ts`, `tests/postgres/postgres-repositories.test.ts`.

Depends on: all prior tasks (the fixtures must match the shipped email-first surface).

### Step 1 — Write the failing tests

**`tests/unit/auth-registration.test.ts`** — full rewrite, email-first:

```ts
import { describe, expect, it } from "vitest";

import { provisionUser, registerUser } from "@/src/modules/identity/application/auth-service";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";

const base = {
  email: "member@example.com",
  displayName: "Test Member",
  password: "Okkhor2026",
  locale: "bn-BD",
} as const;

describe("registration vs provisioning", () => {
  beforeEach(() => resetAuthStoreForTesting());

  it("registerUser always creates a learner, ignoring a roles field", async () => {
    const result = await registerUser({ ...base, roles: ["admin"] } as never);

    expect(result.user.roles).toEqual(["learner"]);
  });

  it("provisionUser sets the roles it is given", async () => {
    const result = await provisionUser({ ...base, roles: ["learner", "scholar"] });

    expect(result.user.roles).toEqual(["learner", "scholar"]);
  });

  it("provisionUser defaults to learner when roles are omitted", async () => {
    const result = await provisionUser({ ...base, email: "second@example.com" });

    expect(result.user.roles).toEqual(["learner"]);
  });
});
```

**`tests/unit/security.test.ts`** — point the provisioned member and the two `loginUser` calls at the
email identifier. Replace the helper and the two `loginUser` calls:

```ts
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
```

```ts
    await expect(
      loginUser({ email: "member@example.com", password: "BrandNew2026" }),
    ).resolves.toBeDefined();
    await expect(loginUser({ email: "member@example.com", password: PASSWORD })).rejects.toMatchObject({
      code: "AUTH_INVALID_CREDENTIALS",
    });
```

```ts
    await expect(loginUser({ email: "member@example.com", password: PASSWORD })).resolves.toBeDefined();
```

The `makeSession`, `listActiveSessions`, and `revokeSession` tests are store-level fixtures and are
unchanged.

**`tests/unit/security-hardening.test.ts`** — replace the two phone-based identities:

```ts
      body: JSON.stringify({
        email: "self-promoter@example.com",
        displayName: "Self Promoter",
        password: "Password1",
        roles: ["admin", "scholar"],
      }),
```

```ts
    const session = await provisionUser({
      email: "session-check@example.com",
      displayName: "Session Check",
      password: "Password1",
      locale: "bn-BD",
      roles: ["learner"],
    });
```

**`tests/integration/auth-routes.test.ts`** — full rewrite. Registration is email-first; the profile
fixtures use a provisioned (verified) member because the profile endpoint is gated for unverified
accounts; clearing the required email is refused.

```ts
import { NextRequest } from "next/server";
import { vi } from "vitest";

import { ACCESS_TOKEN_COOKIE, REFRESH_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { AUTH_RATE_LIMITS } from "@/src/modules/identity/application/auth-rate-limit";
import { provisionUser } from "@/src/modules/identity/application/auth-service";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";
import { resetEphemeralStoreForTesting } from "@/src/modules/platform/infrastructure/ephemeral-store";
import {
  getLastNotificationMessageForTesting,
  resetLogNotificationChannelForTesting,
} from "@/src/modules/platform/infrastructure/log-notification-channel";

import { POST as confirmReset } from "@/app/api/auth/password-reset/confirm/route";
import { POST as requestReset } from "@/app/api/auth/password-reset/request/route";
import { POST as login } from "@/app/api/auth/login/route";
import { POST as logout } from "@/app/api/auth/logout/route";
import { PATCH as updateProfile } from "@/app/api/auth/profile/route";
import { POST as refresh } from "@/app/api/auth/refresh/route";
import { POST as register } from "@/app/api/auth/register/route";
import { GET as session } from "@/app/api/auth/session/route";

function applyCookies(request: NextRequest, cookie?: string) {
  if (cookie) {
    const [name, value] = cookie.split("=");
    request.cookies.set(name, value);
  }

  return request;
}

function jsonRequest(url: string, body: unknown, cookie?: string) {
  return applyCookies(
    new NextRequest(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    }),
    cookie,
  );
}

function patchRequest(url: string, body: unknown, cookie?: string) {
  return applyCookies(
    new NextRequest(url, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    }),
    cookie,
  );
}

const MEMBER_EMAIL = "member@example.com";
const MEMBER_PASSWORD = "Okkhor2026";

function registerBody(overrides: Record<string, unknown> = {}) {
  return {
    email: MEMBER_EMAIL,
    displayName: "Ahsan Habib",
    password: MEMBER_PASSWORD,
    locale: "bn-BD",
    ...overrides,
  };
}

/** A verified member (provisioned, not self-registered) plus the access cookie its session minted. */
async function verifiedAccessCookie(email = MEMBER_EMAIL) {
  const result = await provisionUser({
    email,
    displayName: "Ahsan Habib",
    password: MEMBER_PASSWORD,
    locale: "bn-BD",
    roles: ["learner"],
  });

  return `${ACCESS_TOKEN_COOKIE}=${result.tokens.accessToken}`;
}

describe("auth routes", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetEphemeralStoreForTesting();
    resetLogNotificationChannelForTesting();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("registers, returns cookies, and exposes the session endpoint", async () => {
    const registerResponse = await register(
      jsonRequest("http://localhost/api/auth/register", registerBody()),
    );

    expect(registerResponse.status).toBe(200);

    const accessCookie = registerResponse.cookies.get(ACCESS_TOKEN_COOKIE)?.value;
    const refreshCookie = registerResponse.cookies.get(REFRESH_TOKEN_COOKIE)?.value;

    expect(accessCookie).toBeTruthy();
    expect(refreshCookie).toBeTruthy();

    const sessionRequest = new NextRequest("http://localhost/api/auth/session");
    sessionRequest.cookies.set(ACCESS_TOKEN_COOKIE, String(accessCookie));
    const sessionResponse = await session(sessionRequest);

    const sessionPayload = (await sessionResponse.json()) as {
      user: { email: string };
    };

    expect(sessionResponse.status).toBe(200);
    expect(sessionPayload.user.email).toBe(MEMBER_EMAIL);
  });

  it("logs in, refreshes the session, and logs out", async () => {
    await register(jsonRequest("http://localhost/api/auth/register", registerBody()));

    const loginResponse = await login(
      jsonRequest("http://localhost/api/auth/login", {
        email: MEMBER_EMAIL,
        password: MEMBER_PASSWORD,
      }),
    );

    const refreshCookie = loginResponse.cookies.get(REFRESH_TOKEN_COOKIE)?.value;
    expect(refreshCookie).toBeTruthy();

    const refreshRequest = new NextRequest("http://localhost/api/auth/refresh", {
      method: "POST",
    });
    refreshRequest.cookies.set(REFRESH_TOKEN_COOKIE, String(refreshCookie));
    const refreshResponse = await refresh(refreshRequest);

    expect(refreshResponse.status).toBe(200);
    expect(refreshResponse.cookies.get(REFRESH_TOKEN_COOKIE)?.value).not.toBe(refreshCookie);

    const logoutRequest = new NextRequest("http://localhost/api/auth/logout", {
      method: "POST",
    });
    logoutRequest.cookies.set(REFRESH_TOKEN_COOKIE, String(refreshResponse.cookies.get(REFRESH_TOKEN_COOKIE)?.value));
    const logoutResponse = await logout(logoutRequest);

    expect(logoutResponse.status).toBe(200);
    expect(logoutResponse.cookies.get(ACCESS_TOKEN_COOKIE)?.value).toBe("");
  });

  it("delivers the reset code through the log channel and confirms with it", async () => {
    await register(jsonRequest("http://localhost/api/auth/register", registerBody()));

    const requestResponse = await requestReset(
      jsonRequest("http://localhost/api/auth/password-reset/request", {
        email: MEMBER_EMAIL,
      }),
    );

    const requestPayload = (await requestResponse.json()) as {
      accepted: boolean;
      resetTokenPreview: string;
    };

    expect(requestResponse.status).toBe(200);
    expect(requestPayload.accepted).toBe(true);
    expect(requestPayload.resetTokenPreview).toMatch(/^\d{6}$/);
    expect(getLastNotificationMessageForTesting()?.body).toContain(requestPayload.resetTokenPreview);

    const confirmResponse = await confirmReset(
      jsonRequest("http://localhost/api/auth/password-reset/confirm", {
        token: requestPayload.resetTokenPreview,
        newPassword: "Okkhor3030",
      }),
    );

    expect(confirmResponse.status).toBe(200);
  });

  it("never returns the reset code in the response under a real channel", async () => {
    await register(jsonRequest("http://localhost/api/auth/register", registerBody()));
    vi.stubEnv("NOTIFICATION_CHANNEL_DRIVER", "sms");
    vi.stubEnv("NOTIFICATION_SMS_WEBHOOK_URL", "https://sms.example/send");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("{}", { status: 200 })));

    const requestResponse = await requestReset(
      jsonRequest("http://localhost/api/auth/password-reset/request", {
        email: MEMBER_EMAIL,
      }),
    );

    const payload = (await requestResponse.json()) as {
      accepted: boolean;
      resetTokenPreview?: string;
    };

    expect(payload.accepted).toBe(true);
    expect(payload.resetTokenPreview).toBeUndefined();
  });

  it("rate limits repeated login attempts from the same client", async () => {
    const { limit } = AUTH_RATE_LIMITS.login;

    for (let attempt = 0; attempt < limit; attempt += 1) {
      const response = await login(
        jsonRequest("http://localhost/api/auth/login", {
          email: MEMBER_EMAIL,
          password: MEMBER_PASSWORD,
        }),
      );

      expect(response.status).not.toBe(429);
    }

    const blockedResponse = await login(
      jsonRequest("http://localhost/api/auth/login", {
        email: MEMBER_EMAIL,
        password: MEMBER_PASSWORD,
      }),
    );

    const blockedPayload = (await blockedResponse.json()) as {
      error: { code: string };
    };

    expect(blockedResponse.status).toBe(429);
    expect(blockedPayload.error.code).toBe("AUTH_RATE_LIMITED");
  });

  it("rate limits the reset confirm endpoint", async () => {
    const { limit } = AUTH_RATE_LIMITS.passwordResetConfirm;

    for (let attempt = 0; attempt < limit; attempt += 1) {
      const response = await confirmReset(
        jsonRequest("http://localhost/api/auth/password-reset/confirm", {
          token: "000000",
          newPassword: "Okkhor3030",
        }),
      );

      expect(response.status).not.toBe(429);
    }

    const blockedResponse = await confirmReset(
      jsonRequest("http://localhost/api/auth/password-reset/confirm", {
        token: "000000",
        newPassword: "Okkhor3030",
      }),
    );

    const blockedPayload = (await blockedResponse.json()) as {
      error: { code: string };
    };

    expect(blockedResponse.status).toBe(429);
    expect(blockedPayload.error.code).toBe("AUTH_RATE_LIMITED");
  });

  it("updates the owner's account email through the profile endpoint", async () => {
    const accessCookie = await verifiedAccessCookie();

    const setResponse = await updateProfile(
      patchRequest("http://localhost/api/auth/profile", { email: "new@example.com" }, accessCookie),
    );
    const setPayload = (await setResponse.json()) as { user: { email: string } };

    expect(setResponse.status).toBe(200);
    expect(setPayload.user.email).toBe("new@example.com");
  });

  it("refuses to clear the required account email", async () => {
    const accessCookie = await verifiedAccessCookie();

    const response = await updateProfile(
      patchRequest("http://localhost/api/auth/profile", { email: "" }, accessCookie),
    );
    const payload = (await response.json()) as { error: { code: string } };

    expect(response.status).toBe(400);
    expect(payload.error.code).toBe("AUTH_VALIDATION_FAILED");
  });

  it("rejects an unauthenticated profile update", async () => {
    const response = await updateProfile(
      patchRequest("http://localhost/api/auth/profile", { email: "member@example.com" }),
    );

    const payload = (await response.json()) as { error: { code: string } };

    expect(response.status).toBe(401);
    expect(payload.error.code).toBe("AUTH_UNAUTHORIZED");
  });

  it("rejects a malformed email on the profile endpoint", async () => {
    const accessCookie = await verifiedAccessCookie();

    const response = await updateProfile(
      patchRequest("http://localhost/api/auth/profile", { email: "not-an-email" }, accessCookie),
    );

    const payload = (await response.json()) as { error: { code: string } };

    expect(response.status).toBe(400);
    expect(payload.error.code).toBe("AUTH_VALIDATION_FAILED");
  });
});
```

**`tests/postgres/postgres-repositories.test.ts`** — email-first fixtures plus a verification-code
round-trip. Replace the identifiers, the two `createUser` calls, the `getUserByPhone` assertion, the
`afterAll` cleanup, and add the round-trip test:

```ts
  const suffix = Date.now().toString().slice(-6);
  const scholarEmail = `scholar-${suffix}@pg.example.com`;
  const adminEmail = `admin-${suffix}@pg.example.com`;
  const scholarPhone = `+8801712${suffix}`;
  const adminPhone = `+8801812${suffix}`;
```

```ts
  afterAll(async () => {
    const pool = getSharedPostgresPool();
    await pool.query("DELETE FROM admin_tasks WHERE id = $1", [taskId]);
    await pool.query("DELETE FROM episodes WHERE id = $1", [episodeId]);
    await pool.query("DELETE FROM episode_publishers WHERE user_id = $1", [adminId]);
    await pool.query("DELETE FROM content_items WHERE id = $1", [contentId]);
    await pool.query("DELETE FROM auth_verification_codes WHERE user_id = ANY($1::text[])", [[scholarId, adminId]]);
    await pool.query("DELETE FROM auth_users WHERE id = ANY($1::text[])", [[scholarId, adminId]]);
    await closeSharedPostgresPool();
  });
```

```ts
    await authRepo.createUser({
      id: scholarId,
      email: scholarEmail,
      emailVerifiedAt: now,
      phoneNumber: scholarPhone,
      displayName: "Dr. Postgres Scholar",
      locale: "bn-BD",
      roles: ["learner", "scholar"],
      createdAt: now,
      updatedAt: now,
      passwordUpdatedAt: now,
      passwordHash: "$2a$04$testtesttesttesttesttesttesttesttesttesttesttesttestt",
    });

    await authRepo.createUser({
      id: adminId,
      email: adminEmail,
      emailVerifiedAt: now,
      phoneNumber: adminPhone,
      displayName: "Pure Admin Account",
      locale: "en-BD",
      roles: ["learner", "admin"],
      createdAt: now,
      updatedAt: now,
      passwordUpdatedAt: now,
      passwordHash: "$2a$04$testtesttesttesttesttesttesttesttesttesttesttesttestt",
    });

    const fetched = await authRepo.getUserByEmail(scholarEmail);
    expect(fetched?.id).toBe(scholarId);

    const byPhone = await authRepo.getUserByPhone(scholarPhone);
    expect(byPhone?.id).toBe(scholarId);
```

```ts
  it("round-trips a verification code through PostgresAuthRepository", async () => {
    const authRepo = getPostgresAuthRepository();
    const now = new Date().toISOString();
    const codeId = `pg-code-${randomUUID()}`;

    await authRepo.createVerificationCode({
      id: codeId,
      userId: scholarId,
      purpose: "email_verify",
      destination: scholarEmail,
      codeHash: "code-hash",
      createdAt: now,
      expiresAt: now,
    });

    const latest = await authRepo.getLatestVerificationCode(scholarId, "email_verify");
    expect(latest?.id).toBe(codeId);

    const byHash = await authRepo.getVerificationCodeByHash("code-hash", "email_verify");
    expect(byHash?.id).toBe(codeId);
  });
```

### Step 2 — Run and watch it fail

```
npx vitest run tests/unit/auth-registration.test.ts tests/unit/security.test.ts tests/unit/security-hardening.test.ts tests/integration/auth-routes.test.ts
```

Fails against the un-migrated fixtures: `provisionUser`/`registerUser` reject a missing `email`, and
the register/login/reset route bodies no longer carry `phoneNumber`.

### Step 3 — Implement

No production code — these are fixture-only edits (`Task 9` carries no `Step 3` code of its own; the
"implementation" is the eight assertions above, which now match the shipped surface).

### Step 4 — Run to pass

```
npx vitest run tests/unit/auth-registration.test.ts tests/unit/security.test.ts tests/unit/security-hardening.test.ts tests/integration/auth-routes.test.ts
npm run test:postgres
```

Green. (`test:postgres` self-skips unless `DATABASE_URL` is set.)

### Step 5 — Commit

```
test(identity): migrate the remaining fixtures to the email-first account (2b)
```

---

## Task 10 — Final verification gate

Owner: `code-implementer`. Files: none (verification only).

Depends on: all prior tasks.

### Step 1 — Full static + unit gate

```
npm run typecheck && npm run lint && npm test
```

`typecheck` is the real compiler gate for the whole sweep; `lint` catches stray references; `test`
runs the full unit + integration suite. Resolve any residue before committing.

### Step 2 — The Postgres suite

```
npm run test:postgres
```

Runs `tests/postgres/**` against the local database (auto-skips when `DATABASE_URL` is unset).

### Step 3 — Resolve residues

Fix any remaining compiler or test residue (a stale `phoneNumber` identifier, an unmigrated fixture,
a missing label) and re-run Step 1 until clean.

### Step 4 — Grep checks

```
git grep -n "auth_password_resets" -- src app scripts
git grep -n "identity.credential.fieldPhone\"" -- .
git grep -n "fieldEmailOptional" -- .
git grep -n "user.phoneNumber" -- src app
```

Expected: `auth_password_resets` appears only in the 2b migration's `down` block; the two removed
labels appear nowhere; `user.phoneNumber` appears only in optional-prone spots (the verify-email
routes' destination projection and the checkout customer fallback).

### Step 5 — Commit

```
chore: finish identity-hardening sub-phase 2b (L10 email-first + verification gate)
```

---

## Acceptance criteria (EARS)

- Where a visitor self-registers, when the request succeeds, the account is created **unverified**
  (`emailVerifiedAt` unset) and a 6-digit code is delivered to the submitted email. *(Task 4, 6)*
- Where an account is provisioned or demo-seeded, when it is created, it is marked **verified**
  (`emailVerifiedAt` stamped) and can use the platform immediately. *(Task 4, 8)*
- The account identifier is `email`: it is required and unique, while `phoneNumber` is optional.
  *(Task 1, 3, 8)*
- When an unverified member requests any gated resource, the system returns `AUTH_EMAIL_UNVERIFIED`
  (403) from the server-side resolver, and the edge middleware redirects a browser to
  `/auth/verify?next=<path>`. *(Task 5, 6)*
- The verify screen (`/auth/verify`), session read/refresh/logout, and the verify-email routes are
  reachable by an unverified session with no redirect loop. *(Task 5, 6, 7)*
- When a member submits the delivered code, the system redeems the latest unused `email_verify` code,
  stamps `emailVerifiedAt`, re-mints the session cookies, and the gate opens. *(Task 4, 6)*
- When the code is wrong, expired, already used, or belonged to a different address, the system
  returns `AUTH_VERIFICATION_INVALID` (400) and stamps nothing. *(Task 4)*
- When a member asks to resend, the system re-issues and re-delivers the code; the resend is
  rate-limited to the 60-second cooldown window, and the verify screen counts the cooldown down and
  keeps the control disabled until it elapses. *(Task 4, 7)*
- When a member requests a password reset, the code is stored in `auth_verification_codes` with
  purpose `password_reset`; the confirm path redeems it by hash with no session. *(Task 4)*
- When a member tries to clear the required email through the profile endpoint, the system refuses
  with `AUTH_VALIDATION_FAILED` (400). *(Task 4, 9)*
- The bilingual catalog keeps the same key set in every locale, and the `identity.verify.*` copy
  resolves in both. *(Task 7)*
- The full gate — `npm run typecheck && npm run lint && npm test`, plus `npm run test:postgres` —
  passes on the completed sweep. *(Task 10)*

## Out-of-scope follow-ups (separate plans)

- **SP2 sub-phase 2c** — optional mobile enrollment and SMS `phone_verify` (the `phone_verified_at`
  column ships in 2b but stays unused).
- **SP2 sub-phase 2d** — new-device step-up and a real OTP (`auth_devices`, `login_stepup`).
- **L12** — password policy hardening.
- **SP3** and **SP4** — the remaining audit workstreams.
