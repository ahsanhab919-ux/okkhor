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
