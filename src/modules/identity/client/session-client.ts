"use client";

import type { UserProfile } from "@/src/modules/identity/domain/auth-types";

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
  await fetch("/api/auth/logout", {
    method: "POST",
    credentials: "include",
  });
}

/**
 * The login branches the credential islands act on. A member on a new device returns
 * `step_up_required` with the masked destinations the screen names (2d §6.5); an admin returns
 * `totp_required` (WP-C, C3/C11) or `totp_enroll_required` (WP-C, C4) with the pending secret — the
 * second-factor handle travels in the `okkhor_admin_totp` cookie, never this body.
 */
export type CredentialLoginResult =
  | { status: "authenticated"; user: UserProfile }
  | {
      status: "step_up_required";
      destinations: { email: string; phoneNumber?: string };
    }
  | { status: "totp_required" }
  | { status: "totp_enroll_required"; secret: string; otpAuthUri: string };

/**
 * Signs a user in. A known member device returns `authenticated`; an unrecognised device returns
 * `step_up_required` with the masked destinations (`2d` §6.5, D-14); an admin is routed to the
 * authenticator second factor (WP-C, C3) — every branch is a 200 from the route, never an error.
 * Only a confirmed factor mints a session. `portal` tells the shared `/api/auth/login` route which
 * portal the credential belongs to (spec §4.1); the member screen keeps the `member` default.
 */
export async function login(
  email: string,
  password: string,
  portal: "member" | "admin" = "member",
): Promise<CredentialLoginResult> {
  const payload = await postAuthJson<{
    status?: string;
    user?: UserProfile;
    destinations?: { email: string; phoneNumber?: string };
    secret?: string;
    otpAuthUri?: string;
  }>("/api/auth/login", { email, password, portal });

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

  return { status: "authenticated", user: payload.user };
}

/** Confirms the emailed/SMS `login_stepup` code and returns the now-authenticated member (2d §6.5). */
export async function confirmLoginStepUp(code: string): Promise<UserProfile> {
  const payload = await postAuthJson<{ user: UserProfile }>("/api/auth/login/step-up", { code });

  return payload.user;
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
