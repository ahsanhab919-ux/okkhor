import { randomBytes } from "node:crypto";

import { hashOpaqueToken } from "@/src/modules/identity/domain/auth-hash";

/** Hashes a raw device-cookie value for storage (2d §6.2); the raw value is never persisted. */
export function hashDeviceId(raw: string): string {
  return hashOpaqueToken(raw);
}

/** Generates a fresh opaque device id (256 bits, base64url) for the `okkhor_device` cookie. */
export function generateDeviceId(): string {
  return randomBytes(32).toString("base64url");
}

/**
 * Masks a contact point for display, so the step-up screen names where a code went without echoing the
 * raw value (2d §6.5). `ahsan@example.com` becomes `a•••@example.com`; `+8801712345678` becomes
 * `••••5678`.
 */
export function maskDestination(value: string): string {
  const at = value.indexOf("@");

  if (at > 0) {
    return `${value.slice(0, 1)}•••${value.slice(at)}`;
  }

  const digits = value.replace(/\D/g, "");
  return digits.length >= 4 ? `••••${digits.slice(-4)}` : "••••";
}
