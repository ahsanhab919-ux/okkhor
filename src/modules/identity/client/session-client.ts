"use client";

import type { StaffDirectoryEntry, UserProfile } from "@/src/modules/identity/domain/auth-types";
import type { StaffScope } from "@/src/modules/identity/domain/staff-scopes";

export class SessionClientError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "SessionClientError";
    this.status = status;
  }
}

export type SessionPayload = {
  user: UserProfile;
  sessionId: string;
};

type ApiErrorShape = {
  error?: {
    message?: string;
  };
};

async function parseJson<T>(response: Response): Promise<T> {
  return (await response.json()) as T;
}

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

export async function fetchSession(): Promise<SessionPayload> {
  const response = await fetch("/api/auth/session", {
    method: "GET",
    credentials: "include",
    cache: "no-store",
  });

  if (!response.ok) {
    const payload = await parseJson<ApiErrorShape>(response).catch(() => undefined);
    throw new Error(payload?.error?.message || "Session lookup failed.");
  }

  return parseJson<SessionPayload>(response);
}

export async function refreshSession(): Promise<boolean> {
  const response = await fetch("/api/auth/refresh", {
    method: "POST",
    credentials: "include",
  });

  return response.ok;
}

/**
 * Fetches with the session and heals a lapsed access token once. The access cookie lives 15 minutes
 * while the long-lived refresh cookie is scoped to `/api/auth`, so an island that mounted minutes ago
 * can still hold a page whose every API read now answers `401` — this replays the request exactly once
 * after a rotation instead of surfacing the failure. A second `401` is returned as-is: a genuinely
 * signed-out visitor must not loop, and the route's own rotation grace already makes a concurrent
 * refresh across islands safe.
 */
export async function fetchWithSession(
  input: RequestInfo | URL,
  init?: RequestInit,
): Promise<Response> {
  const response = await fetch(input, init);
  if (response.status !== 401) return response;

  const refreshed = await refreshSession();
  if (!refreshed) return response;

  return fetch(input, init);
}

/**
 * Fetches with a staff session (either owner or regular admin) and heals a lapsed access token
 * once. On `401`, it tries the owner refresh endpoint first and then the standard refresh endpoint,
 * replaying the request once if either rotation succeeds.
 */
export async function fetchWithStaffSession(
  input: RequestInfo | URL,
  init?: RequestInit,
): Promise<Response> {
  const response = await fetch(input, init);
  if (response.status !== 401) return response;

  const refreshed = (await refreshOwnerSession()) || (await refreshSession());
  if (!refreshed) return response;

  return fetch(input, init);
}

export async function ensureSession(): Promise<SessionPayload> {
  try {
    return await fetchSession();
  } catch {
    const refreshed = await refreshSession();

    if (!refreshed) {
      throw new Error("Session refresh failed.");
    }

    return fetchSession();
  }
}

export async function logoutSession() {
  try {
    await postAuthJson<{ success: boolean }>("/api/auth/logout");
  } finally {
    if (typeof window !== "undefined") {
      try {
        window.localStorage.removeItem("okkhor:active-profile");
      } catch {
        // Ignore storage errors in restricted contexts.
      }
      document.cookie = "okkhor_profile=; path=/; max-age=0; samesite=lax";
    }
  }
}

/**
 * The login branches the credential islands act on. A member on a new device returns
 * `step_up_required` with the masked destinations the screen names (2d §6.5); an unproven address
 * returns `email_unverified`, so the screen offers verification (or a password reset) instead of
 * sending the member onward; a proven member with no active plan returns `authenticated` carrying
 * `nextAction: "choose_plan"`. An admin returns `totp_required` (WP-C, C3/C11) or
 * `totp_enroll_required` (WP-C, C4) with the pending secret — the second-factor handle travels in
 * the `okkhor_admin_totp` cookie, never this body.
 */
export type CredentialLoginResult =
  | {
      status: "authenticated";
      user: UserProfile;
      nextAction?: "choose_plan";
      profileCount?: number;
    }
  | { status: "email_unverified" }
  | {
      status: "step_up_required";
      destinations: { email: string; phoneNumber?: string };
    }
  | { status: "totp_required" }
  | { status: "totp_enroll_required"; secret: string; otpAuthUri: string };

/**
 * Signs a user in. A known member device returns `authenticated`; an unproven address returns
 * `email_unverified`; an unrecognised device returns `step_up_required` with the masked destinations
 * (`2d` §6.5, D-14); an admin is routed to the authenticator second factor (WP-C, C3) — every branch
 * is a 200 from the route, never an error. Only a confirmed factor mints a session. `portal` tells
 * the shared `/api/auth/login` route which portal the credential belongs to (spec §4.1); the member
 * screen keeps the `member` default.
 */
export async function login(
  email: string,
  password: string,
  portal: "member" | "admin" = "member",
  rememberMe = true,
  turnstileToken?: string | null,
): Promise<CredentialLoginResult> {
  const payload = await postAuthJson<{
    status?: string;
    user?: UserProfile;
    nextAction?: string;
    profileCount?: number;
    destinations?: { email: string; phoneNumber?: string };
    secret?: string;
    otpAuthUri?: string;
  }>("/api/auth/login", {
    email,
    identifier: email,
    password,
    portal,
    rememberMe,
    ...(turnstileToken ? { turnstileToken } : {}),
  });

  if (payload.status === "email_unverified") {
    return { status: "email_unverified" };
  }

  if (payload.status === "step_up_required" && payload.destinations) {
    return { status: "step_up_required", destinations: payload.destinations };
  }

  if (payload.status === "totp_required") {
    return { status: "totp_required" };
  }

  if (payload.status === "totp_enroll_required" && payload.secret && payload.otpAuthUri) {
    return { status: "totp_enroll_required", secret: payload.secret, otpAuthUri: payload.otpAuthUri };
  }

  if (!payload.user) {
    throw new Error("Authentication request failed.");
  }

  return {
    status: "authenticated",
    user: payload.user,
    ...(payload.nextAction === "choose_plan" ? { nextAction: "choose_plan" as const } : {}),
    ...(typeof payload.profileCount === "number" ? { profileCount: payload.profileCount } : {}),
  };
}

/** Requests a passwordless 6-digit sign-in code for an email or mobile identifier. */
export async function requestLoginCode(
  identifier: string,
): Promise<{ accepted?: boolean; message?: string; codePreview?: string; expiresAt?: string }> {
  return postAuthJson<{
    accepted?: boolean;
    message?: string;
    codePreview?: string;
    expiresAt?: string;
  }>("/api/auth/login-code/request", { identifier });
}

/** Confirms a 6-digit passwordless sign-in code and returns the authenticated member result. */
export async function confirmLoginCode(
  identifier: string,
  code: string,
  rememberMe = true,
): Promise<CredentialLoginResult> {
  const payload = await postAuthJson<{
    status?: string;
    user?: UserProfile;
    nextAction?: string;
    profileCount?: number;
    destinations?: { email: string; phoneNumber?: string };
  }>("/api/auth/login-code/confirm", {
    identifier,
    code,
    rememberMe,
  });

  if (payload.status === "email_unverified") {
    return { status: "email_unverified" };
  }

  if (payload.status === "step_up_required" && payload.destinations) {
    return { status: "step_up_required", destinations: payload.destinations };
  }

  if (!payload.user) {
    throw new Error("Authentication request failed.");
  }

  return {
    status: "authenticated",
    user: payload.user,
    ...(payload.nextAction === "choose_plan" ? { nextAction: "choose_plan" as const } : {}),
    ...(typeof payload.profileCount === "number" ? { profileCount: payload.profileCount } : {}),
  };
}

/**
 * Confirms the emailed/SMS `login_stepup` code and returns the now-authenticated member (2d §6.5),
 * carrying the same post-sign-in plan nudge the credential screen acts on.
 */
export async function confirmLoginStepUp(
  code: string,
): Promise<{ user: UserProfile; nextAction?: "choose_plan"; profileCount?: number }> {
  const payload = await postAuthJson<{
    user: UserProfile;
    nextAction?: string;
    profileCount?: number;
  }>("/api/auth/login/step-up", { code });

  return {
    user: payload.user,
    ...(payload.nextAction === "choose_plan" ? { nextAction: "choose_plan" as const } : {}),
    ...(typeof payload.profileCount === "number" ? { profileCount: payload.profileCount } : {}),
  };
}

/**
 * Confirms an admin's authenticator code (WP-C, C11) and returns the now-authenticated admin. The
 * account is bound by the `okkhor_admin_totp` cookie; only the code is sent.
 */
export async function confirmAdminTotp(code: string): Promise<UserProfile> {
  const payload = await postAuthJson<{ user: UserProfile }>("/api/auth/admin/totp", { code });

  return payload.user;
}

/**
 * Confirms a first-time admin enrolment (WP-C, C4/C6). Returns the authenticated admin plus the ten
 * single-use recovery codes, which are shown to the admin exactly once.
 */
export async function confirmTotpEnrollment(
  code: string,
): Promise<{ user: UserProfile; recoveryCodes: string[] }> {
  const payload = await postAuthJson<{ user: UserProfile; recoveryCodes: string[] }>(
    "/api/auth/admin/totp/enroll",
    { code },
  );

  return { user: payload.user, recoveryCodes: payload.recoveryCodes };
}

/** Redeems a single-use admin recovery code (WP-C, C6) and returns the now-authenticated admin. */
export async function confirmAdminRecovery(code: string): Promise<UserProfile> {
  const payload = await postAuthJson<{ user: UserProfile }>("/api/auth/admin/recovery", { code });

  return payload.user;
}

/** The two branches `/api/auth/owner/login` can answer with — the owner portal has no other state. */
export type OwnerLoginResult =
  | { status: "totp_required" }
  | { status: "totp_enroll_required"; secret: string; otpAuthUri: string };

/**
 * The owner's first factor (spec §4.4). Unlike `login`, this can never resolve `authenticated`: the
 * owner's authenticator is unconditional, so the portal always asks for a second factor.
 */
export async function ownerLogin(email: string, password: string): Promise<OwnerLoginResult> {
  const payload = await postAuthJson<{
    status?: string;
    secret?: string;
    otpAuthUri?: string;
  }>("/api/auth/owner/login", { email, password });

  if (payload.status === "totp_enroll_required" && payload.secret && payload.otpAuthUri) {
    return { status: "totp_enroll_required", secret: payload.secret, otpAuthUri: payload.otpAuthUri };
  }

  if (payload.status === "totp_required") {
    return { status: "totp_required" };
  }

  throw new Error("Authentication request failed.");
}

/** Confirms the owner's authenticator code; the account is bound by the `okkhor_owner_totp` cookie. */
export async function confirmOwnerTotp(code: string): Promise<UserProfile> {
  const payload = await postAuthJson<{ user: UserProfile }>("/api/auth/owner/totp", { code });

  return payload.user;
}

/** Redeems a single-use owner recovery code through the same endpoint as the authenticator code. */
export async function confirmOwnerRecovery(recoveryCode: string): Promise<UserProfile> {
  const payload = await postAuthJson<{ user: UserProfile }>("/api/auth/owner/totp", { recoveryCode });

  return payload.user;
}

/** Confirms a first-time owner enrolment and returns the ten single-use recovery codes once. */
export async function confirmOwnerEnrollment(
  code: string,
): Promise<{ user: UserProfile; recoveryCodes: string[] }> {
  const payload = await postAuthJson<{ user: UserProfile; recoveryCodes: string[] }>(
    "/api/auth/owner/totp/enroll",
    { code },
  );

  return { user: payload.user, recoveryCodes: payload.recoveryCodes };
}

let inFlightOwnerRefresh: Promise<boolean> | null = null;

export async function refreshOwnerSession(): Promise<boolean> {
  if (!inFlightOwnerRefresh) {
    inFlightOwnerRefresh = fetch("/api/auth/owner/refresh", {
      method: "POST",
      credentials: "include",
    })
      .then((response) => response.ok)
      .catch(() => false)
      .finally(() => {
        inFlightOwnerRefresh = null;
      });
  }

  return inFlightOwnerRefresh;
}

export async function ownerLogout(): Promise<void> {
  const response = await fetch("/api/auth/owner/logout", {
    method: "POST",
    credentials: "include",
  });

  if (!response.ok) {
    const payload = await parseJson<ApiErrorShape>(response).catch(() => undefined);
    throw new SessionClientError(payload?.error?.message || "Sign out failed.", response.status);
  }
}

/**
 * The owner console's five mutations (Task 9's `/api/owner/staff` surface). Every one carries a
 * `freshTotp` — the owner's current authenticator code, re-checked server-side per call (§6.4) — so a
 * stolen console session alone cannot change anyone's powers.
 */
async function sendOwnerJson<T>(method: "POST" | "PUT" | "DELETE", url: string, body: unknown): Promise<T> {
  const execute = () =>
    fetch(url, {
      method,
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });

  let response = await execute();

  if (response.status === 401 && (await refreshOwnerSession())) {
    response = await execute();
  }

  if (!response.ok) {
    const payload = await parseJson<ApiErrorShape>(response).catch(() => undefined);
    throw new SessionClientError(payload?.error?.message || "The request failed.", response.status);
  }

  return parseJson<T>(response);
}

export async function ownerListStaff(): Promise<StaffDirectoryEntry[]> {
  const execute = () =>
    fetch("/api/owner/staff", { method: "GET", credentials: "include", cache: "no-store" });

  let response = await execute();

  if (response.status === 401 && (await refreshOwnerSession())) {
    response = await execute();
  }

  if (!response.ok) {
    const payload = await parseJson<ApiErrorShape>(response).catch(() => undefined);
    throw new SessionClientError(payload?.error?.message || "The request failed.", response.status);
  }

  return (await parseJson<{ staff: StaffDirectoryEntry[] }>(response)).staff;
}

export async function ownerInviteStaff(input: {
  email: string;
  displayName: string;
  temporaryPassword: string;
  freshTotp: string;
  scopes?: string[];
}): Promise<UserProfile & { scopes?: StaffScope[] }> {
  const payload = await sendOwnerJson<{ staff: UserProfile & { scopes?: StaffScope[] } }>(
    "POST",
    "/api/owner/staff",
    input,
  );

  return payload.staff;
}

export async function ownerReplaceScopes(input: {
  userId: string;
  scopes: string[];
  freshTotp: string;
}): Promise<string[]> {
  const { userId, ...body } = input;
  const payload = await sendOwnerJson<{ scopes: string[] }>(
    "PUT",
    `/api/owner/staff/${userId}/scopes`,
    body,
  );
  return payload.scopes;
}

export async function ownerGrantScope(input: {
  userId: string;
  scope: string;
  freshTotp: string;
}): Promise<void> {
  const { userId, ...body } = input;
  await sendOwnerJson<{ scopes: unknown }>("POST", `/api/owner/staff/${userId}/scopes`, body);
}

export async function ownerRevokeScope(input: {
  userId: string;
  scope: string;
  freshTotp: string;
}): Promise<void> {
  const { userId, ...body } = input;
  await sendOwnerJson<{ scopes: unknown }>("DELETE", `/api/owner/staff/${userId}/scopes`, body);
}

export async function ownerDeactivateStaff(input: { userId: string; freshTotp: string }): Promise<void> {
  const { userId, ...body } = input;
  await sendOwnerJson<{ success: boolean }>("POST", `/api/owner/staff/${userId}/deactivate`, body);
}

/** Re-issues the pending `login_stepup` code; the account is bound by the `okkhor_stepup` cookie. */
export async function requestLoginStepUp(): Promise<{ sent: boolean }> {
  return postAuthJson<{ sent: boolean }>("/api/auth/login/step-up/request");
}

export async function requestEmailVerification(): Promise<{ sent: boolean }> {
  return postAuthJson<{ sent: boolean }>("/api/auth/verify-email");
}

export async function confirmEmailVerification(code: string): Promise<UserProfile> {
  const payload = await postAuthJson<{ user: UserProfile }>("/api/auth/verify-email/confirm", { code });

  return payload.user;
}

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

export function getUserInitials(displayName: string) {
  const tokens = displayName
    .split(/\s+/)
    .map((token) => token.trim())
    .filter(Boolean)
    .slice(0, 2);

  return tokens.map((token) => token[0]?.toUpperCase() || "").join("") || "OK";
}
