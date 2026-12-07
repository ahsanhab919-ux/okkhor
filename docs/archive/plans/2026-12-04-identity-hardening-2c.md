# Okkhor Identity Hardening (SP2 — sub-phase 2c) — Implementation Plan

- **Date:** 2026-12-04
- **Design spec:** `docs/superpowers/specs/2026-12-04-identity-hardening-2c-design.md`
  (commit `67fd1db`)
- **Source report:** `docs/security/2026-12-04-security-audit-report.md`
- **Branch:** `development`
- **Scope (sub-phase 2c only):** an already-registered, already-verified member may **optionally** add
  a mobile number to `/profile` and prove ownership with a 6-digit **SMS** code
  (`phone_verify`), stamping `phone_verified_at`. The number may be changed or removed.
- **Out of scope here:** sub-phase **2d** (new-device step-up / real OTP, `auth_devices`,
  `login_stepup`), **phone-as-sign-in**, **SMS password reset**, **L12** (password policy), **SP3**,
  **SP4**.

> The SP2 spec (§11, decision D1) gives **each sub-phase its own plan**. This is the plan for **2c**;
> 2d will get its own plan later. Predecessor: `docs/plans/2026-12-04-identity-hardening-2b.md`
> (shipped, commit `c37a243`). 2c is **code-only**: it consumes the `auth_users.phone_number` /
> `auth_users.phone_verified_at` columns, the `auth_verification_codes` table, the `phone_verify`
> purpose, and the widened `NotificationDestination` that 2b shipped, and adds **no migration**.

## Deviations & clarifications from the 2c spec (recorded)

- **The freshly-loaded unverified-number island starts its resend cooldown at 60s.** The spec (§6.4)
  has an already-set-but-unverified number open directly in the **code** state, and (§D-8) gates
  resend on a 60-second cooldown. The remaining cooldown is not persisted or returned by any endpoint,
  so — exactly like `EmailVerificationPanel` — the island seeds `secondsLeft` with
  `PHONE_VERIFICATION_RESEND_COOLDOWN_SECONDS` on mount and counts down. This only affects the button
  caption; the authoritative cooldown is the server-side `phoneVerifyRequest` rate limit, which always
  applies.
- **`POST /api/auth/verify-phone` responds `{ sent: true }` only.** The spec (§6.3) fixes that shape,
  so the endpoint does not echo the stored (normalized) number. The service still returns the updated
  `UserProfile`, and the island shows the number the member submitted until the page is reloaded, at
  which point the server-rendered `initialPhoneNumber` (the normalized value) is shown.

## Global constraints

1. **No backward-compatibility shims.** Okkhor has no external API consumers (2c spec §3); the new
   endpoints are additive and no existing route changes.
2. **2c is a small, code-only slice.** There is no migration and no account-identifier change, so
   unlike 2b the repository typechecks as a whole while tasks are in progress. Each task's **focused**
   verification is still `npx vitest run <the files named in that task>`, and the **full gate** —
   `npm run typecheck && npm run lint && npm test` (plus `npm run test:postgres`) — runs once in the
   final task.
3. **Sequential execution.** Tasks are ordered; later tasks depend on earlier ones (see the table).
4. **Commit after every task.** Conventional commit, e.g.
   `feat(identity): add the phone-enrollment schema and phone verification TTLs (2c)`.
5. **Bilingual parity.** Every new `identity.phoneForm.*` key is added to **both** `en` and `bn`
   catalogs in the same edit; `tests/unit/i18n.test.ts` fails otherwise.

## Decomposition

| # | Title | Owner | Files (created/modified) | Depends on |
|---|-------|-------|--------------------------|-----------|
| 1 | Domain — phone-enrollment schema + verification TTLs | code-implementer | `src/modules/identity/domain/auth-config.ts`, `src/modules/identity/domain/auth-schemas.ts`; create `tests/unit/auth-phone-schemas.test.ts` | — |
| 2 | Application — phone flows + phone rate-limit scopes | code-implementer | `src/modules/identity/application/auth-service.ts`, `src/modules/identity/application/auth-rate-limit.ts`; `tests/unit/auth-service.test.ts`, `tests/unit/auth-rate-limit.test.ts` | 1 |
| 3 | API — verify-phone request/confirm/remove routes | code-implementer | create `app/api/auth/verify-phone/route.ts`, `app/api/auth/verify-phone/confirm/route.ts`; create `tests/integration/auth-phone-verification.test.ts` | 2 |
| 4 | Client & UI & i18n — phone island, `/profile` wiring, catalog | code-implementer | `src/modules/identity/client/session-client.ts`, `src/modules/identity/ui/phone-enrollment-form.tsx` (new), `app/profile/page.tsx`, `src/modules/experience/i18n/messages/{en,bn}/identity.ts`; `tests/unit/session-client.test.ts`, `tests/unit/i18n.test.ts`; create `tests/integration/phone-enrollment-form.test.tsx` | 3 |
| 5 | Final verification gate | code-implementer | — | all |

---

## Task 1 — Domain: phone-enrollment schema + verification TTLs

Owner: `code-implementer`. Files: `src/modules/identity/domain/auth-config.ts`,
`src/modules/identity/domain/auth-schemas.ts`; create `tests/unit/auth-phone-schemas.test.ts`.

Depends on: nothing.

### Step 1 — Write the failing test

Create `tests/unit/auth-phone-schemas.test.ts`:

```ts
import {
  phoneEnrollmentSchema,
  phoneVerificationConfirmSchema,
} from "@/src/modules/identity/domain/auth-schemas";

describe("phone verification schemas", () => {
  it("normalizes a local Bangladesh number to E.164", () => {
    expect(phoneEnrollmentSchema.parse({ phoneNumber: "01712345678" })).toEqual({
      phoneNumber: "+8801712345678",
    });
  });

  it("accepts an already-normalized number", () => {
    expect(phoneEnrollmentSchema.parse({ phoneNumber: "+8801712345678" })).toEqual({
      phoneNumber: "+8801712345678",
    });
  });

  it("rejects an empty or malformed number", () => {
    expect(phoneEnrollmentSchema.safeParse({ phoneNumber: "" }).success).toBe(false);
    expect(phoneEnrollmentSchema.safeParse({ phoneNumber: "not-a-phone" }).success).toBe(false);
  });

  it("accepts exactly six digits for the confirm code", () => {
    expect(phoneVerificationConfirmSchema.parse({ code: "123456" })).toEqual({ code: "123456" });
    expect(phoneVerificationConfirmSchema.safeParse({ code: "12345" }).success).toBe(false);
    expect(phoneVerificationConfirmSchema.safeParse({ code: "abcdef" }).success).toBe(false);
  });
});
```

### Step 2 — Run and watch it fail

```bash
npx vitest run tests/unit/auth-phone-schemas.test.ts
```

Expected: the file fails to collect — `phoneEnrollmentSchema` and `phoneVerificationConfirmSchema`
are not exported yet, so each assertion throws.

### Step 3 — Implement

In `src/modules/identity/domain/auth-config.ts`, append after `EMAIL_VERIFICATION_RESEND_COOLDOWN_SECONDS`
(currently line 8):

```ts
export const PHONE_VERIFICATION_MAX_AGE_SECONDS = 60 * 15;
export const PHONE_VERIFICATION_RESEND_COOLDOWN_SECONDS = 60;
```

In `src/modules/identity/domain/auth-schemas.ts`, add the two schemas after `emailVerificationConfirmSchema`
(currently ending at line 100). The file already imports `isValidBangladeshPhone` and
`normalizeBangladeshPhone` from `phone-auth` and `VERIFICATION_CODE_LENGTH` from `auth-codes`, so no
import change is needed:

```ts
/**
 * The required phone capture behind `POST /api/auth/verify-phone` (2c §6.1): the required variant of
 * `optionalPhoneSchema`, so an empty or malformed number is refused with `AUTH_VALIDATION_FAILED`
 * rather than treated as "no phone".
 */
export const phoneEnrollmentSchema = z.object({
  phoneNumber: z
    .string()
    .trim()
    .min(1, "Enter your mobile number.")
    .transform((value) => normalizeBangladeshPhone(value))
    .refine((value) => isValidBangladeshPhone(value), "Enter a valid Bangladesh mobile number."),
});

/**
 * The phone-verification confirm behind `POST /api/auth/verify-phone/confirm` (2c §6.1): the 6-digit
 * code the member typed. The account comes from the session, never the body.
 */
export const phoneVerificationConfirmSchema = z.object({
  code: z
    .string()
    .trim()
    .regex(
      new RegExp(`^\\d{${VERIFICATION_CODE_LENGTH}}$`),
      `Enter the ${VERIFICATION_CODE_LENGTH}-digit verification code.`,
    ),
});
```

Then append the two types to the type-export block at the bottom of the file (after
`export type PasswordChangeInput = z.infer<typeof passwordChangeSchema>;`, currently line 152):

```ts
export type PhoneEnrollmentInput = z.infer<typeof phoneEnrollmentSchema>;
export type PhoneVerificationConfirmInput = z.infer<typeof phoneVerificationConfirmSchema>;
```

### Step 4 — Run to pass

```bash
npx vitest run tests/unit/auth-phone-schemas.test.ts
```

Expected: 4 passing.

### Step 5 — Commit

```bash
git add src/modules/identity/domain/auth-config.ts src/modules/identity/domain/auth-schemas.ts tests/unit/auth-phone-schemas.test.ts
git commit -m "feat(identity): add the phone-enrollment schema and phone verification TTLs (2c)"
```

---

## Task 2 — Application: phone flows + phone rate-limit scopes

Owner: `code-implementer`. Files: `src/modules/identity/application/auth-service.ts`,
`src/modules/identity/application/auth-rate-limit.ts`; extend `tests/unit/auth-service.test.ts` and
`tests/unit/auth-rate-limit.test.ts`.

Depends on: Task 1 (`phoneEnrollmentSchema`, `phoneVerificationConfirmSchema`, the phone constants).

### Step 1 — Write the failing tests

In `tests/unit/auth-service.test.ts`, extend the import from
`@/src/modules/identity/application/auth-service` to add `removePhoneNumber`, `requestPhoneVerification`,
and `verifyPhone` (the current import list ends at `verifyEmail`):

```ts
import {
  confirmPasswordReset,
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
```

Then append this `describe` block to the end of the file (after the closing `});` of
`describe("auth service", ...)` at line 282):

```ts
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
```

In `tests/unit/auth-rate-limit.test.ts`, append two cases before the closing `});` of
`describe("auth rate limit", ...)` (currently line 77):

```ts
  it("fails closed for the phone-verify request scope when the ephemeral store is unavailable", async () => {
    process.env.EPHEMERAL_STORAGE_DRIVER = "redis";
    delete process.env.REDIS_URL;

    await expect(enforceAuthRateLimit("phoneVerifyRequest", "203.0.113.12")).rejects.toMatchObject({
      code: "AUTH_RATE_LIMITED",
      status: 429,
    });
  });

  it("fails closed for the phone-verify confirm scope when the ephemeral store is unavailable", async () => {
    process.env.EPHEMERAL_STORAGE_DRIVER = "redis";
    delete process.env.REDIS_URL;

    await expect(enforceAuthRateLimit("phoneVerifyConfirm", "203.0.113.13")).rejects.toMatchObject({
      code: "AUTH_RATE_LIMITED",
      status: 429,
    });
  });
```

### Step 2 — Run and watch it fail

```bash
npx vitest run tests/unit/auth-service.test.ts tests/unit/auth-rate-limit.test.ts
```

Expected: `auth-service.test.ts` fails to collect — `removePhoneNumber`, `requestPhoneVerification`,
and `verifyPhone` are not exported. `auth-rate-limit.test.ts` fails on the two new cases because
`phoneVerifyRequest` / `phoneVerifyConfirm` are not keys of `AUTH_RATE_LIMITS`.

### Step 3 — Implement

In `src/modules/identity/application/auth-service.ts`, extend two imports.

The `auth-config` import (currently lines 6–11):

```ts
import {
  ACCESS_TOKEN_MAX_AGE_SECONDS,
  EMAIL_VERIFICATION_MAX_AGE_SECONDS,
  PASSWORD_RESET_MAX_AGE_SECONDS,
  PHONE_VERIFICATION_MAX_AGE_SECONDS,
  REFRESH_TOKEN_MAX_AGE_SECONDS,
} from "@/src/modules/identity/domain/auth-config";
```

The `auth-schemas` import (currently lines 18–39) gains the phone entries; add them in alphabetical
position after `passwordResetRequestSchema`:

```ts
  type PhoneEnrollmentInput,
  phoneEnrollmentSchema,
  type PhoneVerificationConfirmInput,
  phoneVerificationConfirmSchema,
```

Add `issueAndDeliverPhoneVerification` immediately after `issueAndDeliverEmailVerification`
(currently ending at line 206):

```ts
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
```

Add the three use cases immediately after `verifyEmail` (currently ending at line 590):

```ts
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
  const codeMatches = record?.codeHash === hashOpaqueToken(parsed.code);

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
```

In `src/modules/identity/application/auth-rate-limit.ts`, extend the `auth-config` import
(currently lines 3–7) to add the two phone constants:

```ts
import {
  EMAIL_VERIFICATION_MAX_AGE_SECONDS,
  EMAIL_VERIFICATION_RESEND_COOLDOWN_SECONDS,
  PASSWORD_RESET_MAX_AGE_SECONDS,
  PHONE_VERIFICATION_MAX_AGE_SECONDS,
  PHONE_VERIFICATION_RESEND_COOLDOWN_SECONDS,
} from "@/src/modules/identity/domain/auth-config";
```

Append the two scopes inside `AUTH_RATE_LIMITS`, after `emailVerifyConfirm` (currently ending at
line 59):

```ts
  // The resend window is the cooldown itself, so a member cannot spam new codes for one number.
  phoneVerifyRequest: {
    keyPrefix: "okkhor:ratelimit:auth:phone-verify-request",
    limit: 5,
    windowSeconds: PHONE_VERIFICATION_RESEND_COOLDOWN_SECONDS,
    onStoreFailure: "fail-closed",
  },
  // The short 6-digit code needs a brute-force floor; the window matches the code lifetime, so a code
  // cannot be exhausted inside its validity (2c §6.2, §6.3).
  phoneVerifyConfirm: {
    keyPrefix: "okkhor:ratelimit:auth:phone-verify-confirm",
    limit: 10,
    windowSeconds: PHONE_VERIFICATION_MAX_AGE_SECONDS,
    onStoreFailure: "fail-closed",
  },
```

### Step 4 — Run to pass

```bash
npx vitest run tests/unit/auth-service.test.ts tests/unit/auth-rate-limit.test.ts
```

Expected: both files pass (the auth-service suite plus the seven new phone cases; the rate-limit suite
plus the two fail-closed cases).

### Step 5 — Commit

```bash
git add src/modules/identity/application/auth-service.ts src/modules/identity/application/auth-rate-limit.ts tests/unit/auth-service.test.ts tests/unit/auth-rate-limit.test.ts
git commit -m "feat(identity): add the phone enrollment and verification use cases (2c)"
```

---

## Task 3 — API: verify-phone request/confirm/remove routes

Owner: `code-implementer`. Files: create `app/api/auth/verify-phone/route.ts` and
`app/api/auth/verify-phone/confirm/route.ts`; create `tests/integration/auth-phone-verification.test.ts`.

Depends on: Task 2 (`requestPhoneVerification`, `verifyPhone`, `removePhoneNumber`, the two new
rate-limit scopes).

### Step 1 — Write the failing test

Create `tests/integration/auth-phone-verification.test.ts`:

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

import { POST as register } from "@/app/api/auth/register/route";
import { POST as confirmEmail } from "@/app/api/auth/verify-email/confirm/route";
import { POST as confirmPhone } from "@/app/api/auth/verify-phone/confirm/route";
import { DELETE as removePhone, POST as requestPhone } from "@/app/api/auth/verify-phone/route";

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

function deleteRequest(url: string, cookie?: string) {
  return withCookie(
    new NextRequest(url, {
      method: "DELETE",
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

/** Register, clear the email gate through the email-confirm route, and return the verified cookie. */
async function verifiedLearner() {
  const registered = await register(
    jsonRequest("http://localhost/api/auth/register", {
      email: "member@example.com",
      displayName: "Ahsan Habib",
      password: "Okkhor2026",
      locale: "bn-BD",
    }),
  );

  const emailCode = lastDeliveredCode();
  const registeredCookie = String(registered.cookies.get(ACCESS_TOKEN_COOKIE)?.value);

  const confirmed = await confirmEmail(
    jsonRequest(
      "http://localhost/api/auth/verify-email/confirm",
      { code: emailCode },
      `${ACCESS_TOKEN_COOKIE}=${registeredCookie}`,
    ),
  );

  return String(confirmed.cookies.get(ACCESS_TOKEN_COOKIE)?.value);
}

describe("phone verification routes", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetEphemeralStoreForTesting();
    resetLogNotificationChannelForTesting();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("sets a phone number, confirms the code, and stamps the verified stamp", async () => {
    const accessCookie = await verifiedLearner();

    const sendResponse = await requestPhone(
      jsonRequest(
        "http://localhost/api/auth/verify-phone",
        { phoneNumber: "01712345678" },
        `${ACCESS_TOKEN_COOKIE}=${accessCookie}`,
      ),
    );

    expect(sendResponse.status).toBe(200);
    await expect(sendResponse.json()).resolves.toEqual({ sent: true });
    expect(getLastNotificationMessageForTesting()?.destination).toEqual({
      phoneNumber: "+8801712345678",
    });

    const code = lastDeliveredCode();
    const confirmResponse = await confirmPhone(
      jsonRequest(
        "http://localhost/api/auth/verify-phone/confirm",
        { code },
        `${ACCESS_TOKEN_COOKIE}=${accessCookie}`,
      ),
    );

    expect(confirmResponse.status).toBe(200);
    await expect(confirmResponse.json()).resolves.toMatchObject({
      user: { phoneNumber: "+8801712345678", phoneVerifiedAt: expect.any(String) },
    });
  });

  it("removes the phone number and the verified stamp", async () => {
    const accessCookie = await verifiedLearner();

    await requestPhone(
      jsonRequest(
        "http://localhost/api/auth/verify-phone",
        { phoneNumber: "01712345678" },
        `${ACCESS_TOKEN_COOKIE}=${accessCookie}`,
      ),
    );
    await confirmPhone(
      jsonRequest(
        "http://localhost/api/auth/verify-phone/confirm",
        { code: lastDeliveredCode() },
        `${ACCESS_TOKEN_COOKIE}=${accessCookie}`,
      ),
    );

    const removeResponse = await removePhone(
      deleteRequest("http://localhost/api/auth/verify-phone", `${ACCESS_TOKEN_COOKIE}=${accessCookie}`),
    );

    expect(removeResponse.status).toBe(200);
    const payload = (await removeResponse.json()) as {
      user: { phoneNumber?: string; phoneVerifiedAt?: string };
    };
    expect(payload.user.phoneNumber).toBeUndefined();
    expect(payload.user.phoneVerifiedAt).toBeUndefined();
  });

  it("rejects a wrong phone code", async () => {
    const accessCookie = await verifiedLearner();

    await requestPhone(
      jsonRequest(
        "http://localhost/api/auth/verify-phone",
        { phoneNumber: "01712345678" },
        `${ACCESS_TOKEN_COOKIE}=${accessCookie}`,
      ),
    );

    const response = await confirmPhone(
      jsonRequest(
        "http://localhost/api/auth/verify-phone/confirm",
        { code: "000000" },
        `${ACCESS_TOKEN_COOKIE}=${accessCookie}`,
      ),
    );

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({
      error: { code: "AUTH_VERIFICATION_INVALID" },
    });
  });

  it("refuses the phone routes for an unverified member", async () => {
    const registered = await register(
      jsonRequest("http://localhost/api/auth/register", {
        email: "member@example.com",
        displayName: "Ahsan Habib",
        password: "Okkhor2026",
        locale: "bn-BD",
      }),
    );
    const unverifiedCookie = String(registered.cookies.get(ACCESS_TOKEN_COOKIE)?.value);

    const response = await requestPhone(
      jsonRequest(
        "http://localhost/api/auth/verify-phone",
        { phoneNumber: "01712345678" },
        `${ACCESS_TOKEN_COOKIE}=${unverifiedCookie}`,
      ),
    );

    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toMatchObject({
      error: { code: "AUTH_EMAIL_UNVERIFIED" },
    });
  });
});
```

### Step 2 — Run and watch it fail

```bash
npx vitest run tests/integration/auth-phone-verification.test.ts
```

Expected: the file fails to collect — the two `verify-phone` route modules do not exist yet.

### Step 3 — Implement

Create `app/api/auth/verify-phone/route.ts`:

```ts
import { NextRequest } from "next/server";

import { authErrorResponse, authJson } from "@/src/modules/identity/api/auth-http";
import { enforceAuthRateLimit } from "@/src/modules/identity/application/auth-rate-limit";
import {
  getSessionFromAccessToken,
  removePhoneNumber,
  requestPhoneVerification,
} from "@/src/modules/identity/application/auth-service";
import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";

export const runtime = "nodejs";

/** Resolve the acting member; the phone flow is only reachable behind the email gate (2c §6.3). */
async function resolveActor(request: NextRequest) {
  const accessToken = request.cookies.get(ACCESS_TOKEN_COOKIE)?.value;

  if (!accessToken) {
    throw new AuthError("Access token is required.", "AUTH_UNAUTHORIZED", 401);
  }

  return getSessionFromAccessToken(accessToken);
}

/**
 * Sets or changes the acting member's mobile number and issues a `phone_verify` code (2c §6.3). The
 * phone travels in the body because it must be written, unlike the email resend which targets the
 * account's stored address.
 */
export async function POST(request: NextRequest) {
  try {
    const actor = await resolveActor(request);
    await enforceAuthRateLimit("phoneVerifyRequest", actor.user.email);
    const body = await request.json();
    await requestPhoneVerification({ id: actor.user.id }, body);

    return authJson({ sent: true });
  } catch (error) {
    return authErrorResponse(error);
  }
}

/** Removes the acting member's mobile number and its verified stamp (2c §6.3, D-7). */
export async function DELETE(request: NextRequest) {
  try {
    const actor = await resolveActor(request);
    const user = await removePhoneNumber({ id: actor.user.id });

    return authJson({ user });
  } catch (error) {
    return authErrorResponse(error);
  }
}
```

Create `app/api/auth/verify-phone/confirm/route.ts`:

```ts
import { NextRequest } from "next/server";

import {
  authErrorResponse,
  authJson,
  getClientIdentifier,
} from "@/src/modules/identity/api/auth-http";
import { enforceAuthRateLimit } from "@/src/modules/identity/application/auth-rate-limit";
import {
  getSessionFromAccessToken,
  verifyPhone,
} from "@/src/modules/identity/application/auth-service";
import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";

export const runtime = "nodejs";

/** Resolve the acting member; the phone flow is only reachable behind the email gate (2c §6.3). */
async function resolveActor(request: NextRequest) {
  const accessToken = request.cookies.get(ACCESS_TOKEN_COOKIE)?.value;

  if (!accessToken) {
    throw new AuthError("Access token is required.", "AUTH_UNAUTHORIZED", 401);
  }

  return getSessionFromAccessToken(accessToken);
}

/**
 * The phone-verification confirm behind `POST /api/auth/verify-phone/confirm` (2c §6.3). The code is
 * brute-force limited per client; the account comes from the session, and no session is re-minted
 * (D-6) — the phone is not an auth factor.
 */
export async function POST(request: NextRequest) {
  try {
    await enforceAuthRateLimit("phoneVerifyConfirm", getClientIdentifier(request));

    const actor = await resolveActor(request);
    const body = await request.json();
    const user = await verifyPhone({ id: actor.user.id }, body);

    return authJson({ user });
  } catch (error) {
    return authErrorResponse(error);
  }
}
```

### Step 4 — Run to pass

```bash
npx vitest run tests/integration/auth-phone-verification.test.ts
```

Expected: 4 passing.

### Step 5 — Commit

```bash
git add app/api/auth/verify-phone/route.ts app/api/auth/verify-phone/confirm/route.ts tests/integration/auth-phone-verification.test.ts
git commit -m "feat(identity): add the verify-phone request, confirm, and remove routes (2c)"
```

---

## Task 4 — Client & UI & i18n: phone island, `/profile` wiring, catalog

Owner: `code-implementer`. Files: `src/modules/identity/client/session-client.ts`,
`src/modules/identity/ui/phone-enrollment-form.tsx` (new), `app/profile/page.tsx`,
`src/modules/experience/i18n/messages/en/identity.ts`,
`src/modules/experience/i18n/messages/bn/identity.ts`; extend `tests/unit/session-client.test.ts` and
`tests/unit/i18n.test.ts`; create `tests/integration/phone-enrollment-form.test.tsx`.

Depends on: Task 3 (the endpoints the wrappers call) and Task 1 (the cooldown constant the island
reads).

### Step 1 — Write the failing tests

In `tests/unit/session-client.test.ts`, extend the import from
`@/src/modules/identity/client/session-client` to add `confirmPhoneVerification`, `removePhoneNumber`,
and `requestPhoneVerification` (the current list ends at `requestEmailVerification`):

```ts
import {
  confirmEmailVerification,
  confirmPhoneVerification,
  ensureSession,
  getUserInitials,
  removePhoneNumber,
  requestEmailVerification,
  requestPhoneVerification,
} from "@/src/modules/identity/client/session-client";
```

Then append this case before the closing `});` of `describe("session client", ...)` (currently
line 91):

```ts
  it("drives the phone enrollment endpoints", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ sent: true }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ user: { id: "u-1" } }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ user: { id: "u-1" } }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(requestPhoneVerification("01712345678")).resolves.toEqual({ sent: true });
    expect((await confirmPhoneVerification("123456")).id).toBe("u-1");
    expect((await removePhoneNumber()).id).toBe("u-1");

    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      "/api/auth/verify-phone",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ phoneNumber: "01712345678" }),
      }),
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      "/api/auth/verify-phone/confirm",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ code: "123456" }),
      }),
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      3,
      "/api/auth/verify-phone",
      expect.objectContaining({
        method: "DELETE",
      }),
    );
  });
```

In `tests/unit/i18n.test.ts`, append a case inside `describe("i18n catalog", ...)` (after the
"no longer ships the removed phone-OTP demo copy" case at line 51):

```ts
  it("ships the phone-enrollment island copy in both locales", () => {
    expect(t("en", "identity.phoneForm.fieldPhone").length).toBeGreaterThan(0);
    expect(t("en", "identity.phoneForm.confirm").length).toBeGreaterThan(0);
    expect(t("bn", "identity.phoneForm.fieldPhone").length).toBeGreaterThan(0);
  });
```

Create `tests/integration/phone-enrollment-form.test.tsx`:

```tsx
import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { vi } from "vitest";

import {
  PhoneEnrollmentForm,
  type PhoneEnrollmentFormLabels,
} from "@/src/modules/identity/ui/phone-enrollment-form";

const labels: PhoneEnrollmentFormLabels = {
  fieldPhone: "Mobile number",
  statusNone: "Add a mobile number to receive account alerts by SMS.",
  statusUnverified: "This number is waiting for verification.",
  statusVerified: "This mobile number is verified.",
  send: "Send code",
  sending: "Sending...",
  fieldCode: "Verification code",
  confirm: "Confirm",
  confirming: "Confirming...",
  resend: "Resend code",
  resendIn: "Resend in {seconds}s",
  resent: "A new code is on its way.",
  change: "Change number",
  remove: "Remove number",
  removing: "Removing...",
  invalid: "That code is incorrect or has expired.",
  requestFailed: "Could not send the code. Please try again.",
  saved: "Mobile number saved. Enter the code we sent you.",
  savedVerified: "Mobile number verified.",
};

describe("PhoneEnrollmentForm", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("sends a code, confirms it, and reports the number as verified", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).endsWith("/confirm")) {
        return new Response(JSON.stringify({ user: { id: "u-1" } }), { status: 200 });
      }

      return new Response(JSON.stringify({ sent: true }), { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<PhoneEnrollmentForm initialVerified={false} labels={labels} />);

    fireEvent.change(screen.getByLabelText("Mobile number"), { target: { value: "01712345678" } });
    fireEvent.click(screen.getByRole("button", { name: "Send code" }));

    await waitFor(() => {
      expect(screen.getByLabelText("Verification code")).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText("Verification code"), { target: { value: "123456" } });
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));

    await waitFor(() => {
      expect(screen.getByText("Mobile number verified.")).toBeInTheDocument();
    });
  });

  it("opens in the verified state when the number is already proven", () => {
    render(<PhoneEnrollmentForm initialPhoneNumber="+8801712345678" initialVerified labels={labels} />);

    expect(screen.getByText("This mobile number is verified.")).toBeInTheDocument();
  });
});
```

### Step 2 — Run and watch it fail

```bash
npx vitest run tests/unit/session-client.test.ts tests/unit/i18n.test.ts tests/integration/phone-enrollment-form.test.tsx
```

Expected: `session-client.test.ts` fails to collect (three missing exports); `i18n.test.ts` fails the
new case (`identity.phoneForm.fieldPhone` is missing); `phone-enrollment-form.test.tsx` fails to
collect (the island module does not exist).

### Step 3 — Implement

In `src/modules/identity/client/session-client.ts`, append the three wrappers after
`confirmEmailVerification` (currently ending at line 89):

```ts
export async function requestPhoneVerification(phoneNumber: string): Promise<{ sent: boolean }> {
  return postAuthJson<{ sent: boolean }>("/api/auth/verify-phone", { phoneNumber });
}

export async function confirmPhoneVerification(code: string): Promise<UserProfile> {
  const payload = await postAuthJson<{ user: UserProfile }>("/api/auth/verify-phone/confirm", { code });

  return payload.user;
}

export async function removePhoneNumber(): Promise<UserProfile> {
  const response = await fetch("/api/auth/verify-phone", {
    method: "DELETE",
    credentials: "include",
  });

  if (!response.ok) {
    const payload = await parseJson<ApiErrorShape>(response).catch(() => undefined);
    throw new Error(payload?.error?.message || "Authentication request failed.");
  }

  const payload = await parseJson<{ user: UserProfile }>(response);

  return payload.user;
}
```

Create `src/modules/identity/ui/phone-enrollment-form.tsx`:

```tsx
"use client";

import React, { useEffect, useState } from "react";

import {
  confirmPhoneVerification,
  removePhoneNumber,
  requestPhoneVerification,
} from "@/src/modules/identity/client/session-client";
import { PHONE_VERIFICATION_RESEND_COOLDOWN_SECONDS } from "@/src/modules/identity/domain/auth-config";

type Phase = "idle" | "code" | "verified";
type StatusTone = "neutral" | "success" | "error";

/** The localized copy the account-mobile island needs, resolved server-side (`ADR-002`). */
export type PhoneEnrollmentFormLabels = {
  fieldPhone: string;
  statusNone: string;
  statusUnverified: string;
  statusVerified: string;
  send: string;
  sending: string;
  fieldCode: string;
  confirm: string;
  confirming: string;
  resend: string;
  resendIn: string;
  resent: string;
  change: string;
  remove: string;
  removing: string;
  invalid: string;
  requestFailed: string;
  saved: string;
  savedVerified: string;
};

function initialPhase(initialPhoneNumber: string | undefined, initialVerified: boolean): Phase {
  if (initialVerified) {
    return "verified";
  }

  return initialPhoneNumber ? "code" : "idle";
}

/**
 * The optional account-mobile island on `/profile` (2c §6.4), a sibling of `EmailSettingsForm`. It is
 * a tiny `"use client"` leaf: local state plus the three phone endpoints. It only submits on an
 * explicit press — never on the sixth digit — and the resend control stays disabled until the
 * sixty-second cooldown elapses.
 */
export function PhoneEnrollmentForm({
  initialPhoneNumber,
  initialVerified,
  labels,
}: {
  initialPhoneNumber?: string;
  initialVerified: boolean;
  labels: PhoneEnrollmentFormLabels;
}) {
  const [phase, setPhase] = useState<Phase>(initialPhase(initialPhoneNumber, initialVerified));
  const [phoneNumber, setPhoneNumber] = useState(initialPhoneNumber ?? "");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(PHONE_VERIFICATION_RESEND_COOLDOWN_SECONDS);
  const [statusTone, setStatusTone] = useState<StatusTone>(initialVerified ? "success" : "neutral");
  const [statusMessage, setStatusMessage] = useState(
    initialVerified ? labels.statusVerified : initialPhoneNumber ? labels.statusUnverified : labels.statusNone,
  );

  useEffect(() => {
    if (phase !== "code" || secondsLeft <= 0) {
      return;
    }

    const timer = setInterval(() => {
      setSecondsLeft((value) => (value <= 1 ? 0 : value - 1));
    }, 1000);

    return () => clearInterval(timer);
  }, [phase, secondsLeft]);

  async function sendCode(target: string, isResend: boolean) {
    setBusy(true);

    try {
      await requestPhoneVerification(target);
      setPhoneNumber(target);
      setPhase("code");
      setSecondsLeft(PHONE_VERIFICATION_RESEND_COOLDOWN_SECONDS);
      setStatusTone("success");
      setStatusMessage(isResend ? labels.resent : labels.saved);
    } catch (error) {
      setStatusTone("error");
      setStatusMessage(error instanceof Error ? error.message : labels.requestFailed);
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirm() {
    setBusy(true);

    try {
      await confirmPhoneVerification(code.trim());
      setPhase("verified");
      setStatusTone("success");
      setStatusMessage(labels.savedVerified);
    } catch (error) {
      setStatusTone("error");
      setStatusMessage(error instanceof Error ? error.message : labels.invalid);
    } finally {
      setBusy(false);
    }
  }

  async function handleRemove() {
    setBusy(true);

    try {
      await removePhoneNumber();
      setPhoneNumber("");
      setCode("");
      setPhase("idle");
      setStatusTone("neutral");
      setStatusMessage(labels.statusNone);
    } catch (error) {
      setStatusTone("error");
      setStatusMessage(error instanceof Error ? error.message : labels.requestFailed);
    } finally {
      setBusy(false);
    }
  }

  const statusToneClass = `auth-status auth-status--${statusTone}`;

  if (phase === "verified") {
    return (
      <div className="credential-panel">
        <p className={statusToneClass} role="status">
          {statusMessage}
        </p>

        <div className="hero-actions hero-actions--stackable">
          <button className="button" disabled={busy} onClick={() => setPhase("idle")} type="button">
            {labels.change}
          </button>
          <button className="button" disabled={busy} onClick={() => void handleRemove()} type="button">
            {busy ? labels.removing : labels.remove}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="credential-panel">
      <div className="field-grid">
        <label className="field">
          <span>{labels.fieldPhone}</span>
          <input
            inputMode="tel"
            name="account-phone"
            onChange={(event) => setPhoneNumber(event.target.value)}
            placeholder="01XXXXXXXXX"
            type="tel"
            value={phoneNumber}
          />
        </label>

        {phase === "code" ? (
          <label className="field">
            <span>{labels.fieldCode}</span>
            <input
              autoComplete="one-time-code"
              inputMode="numeric"
              maxLength={6}
              name="phone-code"
              onChange={(event) => setCode(event.target.value.replace(/\D/g, ""))}
              value={code}
            />
          </label>
        ) : null}
      </div>

      <p className={statusToneClass} role={statusTone === "error" ? "alert" : "status"}>
        {statusMessage}
      </p>

      <div className="hero-actions hero-actions--stackable">
        {phase === "idle" ? (
          <button
            className="button button--primary"
            disabled={busy || phoneNumber.trim().length === 0}
            onClick={() => void sendCode(phoneNumber.trim(), false)}
            type="button"
          >
            {busy ? labels.sending : labels.send}
          </button>
        ) : (
          <>
            <button
              className="button button--primary"
              disabled={busy || code.length !== 6}
              onClick={() => void handleConfirm()}
              type="button"
            >
              {busy ? labels.confirming : labels.confirm}
            </button>
            <button
              className="button"
              disabled={busy || secondsLeft > 0}
              onClick={() => void sendCode(phoneNumber.trim(), true)}
              type="button"
            >
              {secondsLeft > 0 ? labels.resendIn.replace("{seconds}", String(secondsLeft)) : labels.resend}
            </button>
            <button className="button" disabled={busy} onClick={() => setPhase("idle")} type="button">
              {labels.change}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
```

In `src/modules/experience/i18n/messages/en/identity.ts`, add this block after the
`identity.emailForm.*` block (currently ending at line 89):

```ts
  // phone-enrollment-form.tsx — the account-mobile island on /profile.
  "identity.phoneForm.fieldPhone": "Mobile number",
  "identity.phoneForm.statusNone": "Add a mobile number to receive account alerts by SMS.",
  "identity.phoneForm.statusUnverified": "This number is waiting for verification.",
  "identity.phoneForm.statusVerified": "This mobile number is verified.",
  "identity.phoneForm.send": "Send code",
  "identity.phoneForm.sending": "Sending...",
  "identity.phoneForm.fieldCode": "Verification code",
  "identity.phoneForm.confirm": "Confirm",
  "identity.phoneForm.confirming": "Confirming...",
  "identity.phoneForm.resend": "Resend code",
  "identity.phoneForm.resendIn": "Resend in {seconds}s",
  "identity.phoneForm.resent": "A new code is on its way.",
  "identity.phoneForm.change": "Change number",
  "identity.phoneForm.remove": "Remove number",
  "identity.phoneForm.removing": "Removing...",
  "identity.phoneForm.invalid": "That code is incorrect or has expired.",
  "identity.phoneForm.requestFailed": "Could not send the code. Please try again.",
  "identity.phoneForm.saved": "Mobile number saved. Enter the code we sent you.",
  "identity.phoneForm.savedVerified": "Mobile number verified.",
```

In `src/modules/experience/i18n/messages/bn/identity.ts`, add the matching block after the
`identity.emailForm.*` block (currently ending at line 90):

```ts
  // phone-enrollment-form.tsx — the account-mobile island on /profile.
  "identity.phoneForm.fieldPhone": "মোবাইল নম্বর",
  "identity.phoneForm.statusNone": "এসএমএস-এ অ্যাকাউন্ট সতর্কতা পেতে একটি মোবাইল নম্বর যোগ করুন।",
  "identity.phoneForm.statusUnverified": "এই নম্বরটি যাচাইয়ের অপেক্ষায় আছে।",
  "identity.phoneForm.statusVerified": "এই মোবাইল নম্বরটি যাচাইকৃত।",
  "identity.phoneForm.send": "কোড পাঠান",
  "identity.phoneForm.sending": "পাঠানো হচ্ছে...",
  "identity.phoneForm.fieldCode": "যাচাইকরণ কোড",
  "identity.phoneForm.confirm": "নিশ্চিত করুন",
  "identity.phoneForm.confirming": "নিশ্চিত করা হচ্ছে...",
  "identity.phoneForm.resend": "কোড পুনরায় পাঠান",
  "identity.phoneForm.resendIn": "{seconds} সেকেন্ডে পুনরায় পাঠান",
  "identity.phoneForm.resent": "একটি নতুন কোড পাঠানো হয়েছে।",
  "identity.phoneForm.change": "নম্বর পরিবর্তন করুন",
  "identity.phoneForm.remove": "নম্বর মুছুন",
  "identity.phoneForm.removing": "মুছে ফেলা হচ্ছে...",
  "identity.phoneForm.invalid": "কোডটি ভুল বা মেয়াদোত্তীর্ণ।",
  "identity.phoneForm.requestFailed": "কোড পাঠানো যায়নি। আবার চেষ্টা করুন।",
  "identity.phoneForm.saved": "মোবাইল নম্বর সংরক্ষিত হয়েছে। আমরা যে কোড পাঠিয়েছি তা লিখুন।",
  "identity.phoneForm.savedVerified": "মোবাইল নম্বর যাচাইকৃত।",
```

In `app/profile/page.tsx`, add the import beside the existing email-form import (currently line 11):

```ts
import { PhoneEnrollmentForm } from "@/src/modules/identity/ui/phone-enrollment-form";
```

and render the island immediately after the `EmailSettingsForm` element (currently ending at line 69):

```tsx
      <PhoneEnrollmentForm
        initialPhoneNumber={viewer.user.phoneNumber}
        initialVerified={Boolean(viewer.user.phoneVerifiedAt)}
        labels={{
          fieldPhone: t(locale, "identity.phoneForm.fieldPhone"),
          statusNone: t(locale, "identity.phoneForm.statusNone"),
          statusUnverified: t(locale, "identity.phoneForm.statusUnverified"),
          statusVerified: t(locale, "identity.phoneForm.statusVerified"),
          send: t(locale, "identity.phoneForm.send"),
          sending: t(locale, "identity.phoneForm.sending"),
          fieldCode: t(locale, "identity.phoneForm.fieldCode"),
          confirm: t(locale, "identity.phoneForm.confirm"),
          confirming: t(locale, "identity.phoneForm.confirming"),
          resend: t(locale, "identity.phoneForm.resend"),
          resendIn: t(locale, "identity.phoneForm.resendIn"),
          resent: t(locale, "identity.phoneForm.resent"),
          change: t(locale, "identity.phoneForm.change"),
          remove: t(locale, "identity.phoneForm.remove"),
          removing: t(locale, "identity.phoneForm.removing"),
          invalid: t(locale, "identity.phoneForm.invalid"),
          requestFailed: t(locale, "identity.phoneForm.requestFailed"),
          saved: t(locale, "identity.phoneForm.saved"),
          savedVerified: t(locale, "identity.phoneForm.savedVerified"),
        }}
      />
```

### Step 4 — Run to pass

```bash
npx vitest run tests/unit/session-client.test.ts tests/unit/i18n.test.ts tests/integration/phone-enrollment-form.test.tsx
```

Expected: all three files pass.

### Step 5 — Commit

```bash
git add src/modules/identity/client/session-client.ts src/modules/identity/ui/phone-enrollment-form.tsx app/profile/page.tsx src/modules/experience/i18n/messages/en/identity.ts src/modules/experience/i18n/messages/bn/identity.ts tests/unit/session-client.test.ts tests/unit/i18n.test.ts tests/integration/phone-enrollment-form.test.tsx
git commit -m "feat(identity): add the phone-enrollment island on /profile (2c)"
```

---

## Task 5 — Final verification gate

Owner: `code-implementer`. Files: none.

Depends on: all.

### Step 1 — Full static + unit gate

```bash
npm run typecheck && npm run lint && npm test
```

Expected: `tsc --noEmit` clean, `eslint .` clean, and the full vitest suite green (including the four
2c files: `tests/unit/auth-phone-schemas.test.ts`, the extended `tests/unit/auth-service.test.ts` and
`tests/unit/auth-rate-limit.test.ts`, the extended `tests/unit/session-client.test.ts` and
`tests/unit/i18n.test.ts`, `tests/integration/auth-phone-verification.test.ts`, and
`tests/integration/phone-enrollment-form.test.tsx`).

### Step 2 — The Postgres suite

2c adds **no** table and **no** column, so no new Postgres coverage is expected. Run the existing
suite to confirm nothing regressed:

```bash
npm run test:postgres
```

Expected: green where `DATABASE_URL` is set; the suite auto-skips when it is not.

### Step 3 — Resolve residues

If Steps 1–2 surface failures, fix them and re-run the focused file list from the owning task before
re-running the full gate. Commit any residue fix as a follow-up of the task that owned the file.

### Step 4 — Grep checks

Confirm the surface is complete and nothing leaked out of scope:

```bash
grep -rn "phone_verify" src app | sort
grep -rn "PHONE_VERIFICATION_MAX_AGE_SECONDS\|PHONE_VERIFICATION_RESEND_COOLDOWN_SECONDS" src | sort
grep -rn "login_stepup\|auth_devices" src app migrations | sort
grep -rni "TBD\|TODO\|FIXME" docs/plans/2026-12-04-identity-hardening-2c.md
```

Expected:
- `phone_verify` appears only in `auth-service.ts` (the issue + redeem calls).
- Both `PHONE_VERIFICATION_*` constants are defined in `auth-config.ts` and referenced in
  `auth-service.ts` and `auth-rate-limit.ts` only.
- `login_stepup` / `auth_devices` are still **absent** (2d territory).
- The placeholder grep prints nothing.

### Step 5 — Commit

```bash
git commit --allow-empty -m "chore: finish identity-hardening sub-phase 2c (optional mobile enrollment + SMS verification)"
```

---

## Acceptance criteria (EARS)

- Where an email-verified member submits a mobile number, when the request succeeds, the number is
  normalized to E.164, stored, and a fresh `phone_verify` code is delivered to that number.
  *(Task 2, 3)*
- When a member changes their number, the system clears `phoneVerifiedAt` and issues a fresh code, and
  a code issued for the former number is refused. *(Task 2)*
- When a member submits the delivered code, the system redeems the latest unused `phone_verify` code
  whose destination matches the current number, marks it used, and stamps `phoneVerifiedAt` — without
  minting a new session. *(Task 2, 3)*
- When the code is wrong, expired, already used, or belonged to a different number, the system returns
  `AUTH_VERIFICATION_INVALID` (400) and stamps nothing. *(Task 2, 3)*
- When a member submits a number already owned by another account, the system refuses with
  `AUTH_USER_EXISTS` (409). *(Task 2)*
- When a member removes their number, the system clears both `phoneNumber` and `phoneVerifiedAt`.
  *(Task 2, 3)*
- The phone flow requires an email-verified session: an unverified member is refused with
  `AUTH_EMAIL_UNVERIFIED` (403). *(Task 3)*
- While the resend cooldown is live, the island keeps the resend control disabled and counts it down;
  the server-side `phoneVerifyRequest` window enforces the same cooldown. *(Task 2, 4)*
- The rate-limit scopes `phoneVerifyRequest` / `phoneVerifyConfirm` fail **closed** when the ephemeral
  store is unavailable. *(Task 2)*
- The bilingual catalog keeps the same key set in every locale, and `identity.phoneForm.*` resolves in
  both `en` and `bn`. *(Task 4)*
- The full gate — `npm run typecheck && npm run lint && npm test`, plus `npm run test:postgres` —
  passes on the completed slice. *(Task 5)*

## Out-of-scope follow-ups (separate plans)

- **SP2 sub-phase 2d** — new-device step-up (`login_stepup`), `auth_devices`, admin-always step-up.
- **Deferred, unassigned** — phone-as-sign-in; SMS password reset.
- **L12** — password policy hardening.
- **Parent-spec follow-ups** — transport/input hardening (**SP4**); discipline catalog (**SP3**).
