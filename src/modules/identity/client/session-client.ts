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

/** The step-up-required login branch, carrying the masked destinations the screen names (2d §6.5). */
export type CredentialLoginResult =
  | { status: "authenticated"; user: UserProfile }
  | {
      status: "step_up_required";
      destinations: { email: string; phoneNumber?: string };
    };

/**
 * Signs a member in. A known device returns `authenticated`; an unrecognised device (or any admin)
 * returns `step_up_required` with the masked destinations — a 200 from the route, never an error
 * (`2d` §6.5, D-14). Only the confirmed step-up mints a session.
 */
export async function login(email: string, password: string): Promise<CredentialLoginResult> {
  const payload = await postAuthJson<{
    status?: string;
    user?: UserProfile;
    destinations?: { email: string; phoneNumber?: string };
  }>("/api/auth/login", { email, password });

  if (payload.status === "step_up_required" && payload.destinations) {
    return { status: "step_up_required", destinations: payload.destinations };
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
