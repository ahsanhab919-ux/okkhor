/**
 * The paid-video delivery token contract, shared by the HLS broker (which signs) and the media-edge
 * Worker (which verifies). It is deliberately dependency-free — Web Crypto and the standard encoding
 * globals only — so it type-checks under both the Next.js app and the Worker runtime, and both sides
 * provably agree on the exact string they HMAC (`docs/security/media-delivery-hardening.md`).
 *
 * Delivery token: `base64url(HMAC-SHA256(secret, "<key>\n<expires>\n<viewer>"))`. `viewer` is the
 * `"<userId>:<deviceId>"` carried by the signed viewer cookie, or `""` for unbound (free) delivery.
 * Viewer cookie (`M8`): `"<expires>.<base64url(viewer)>.<signature>"`, where the signature is
 * `base64url(HMAC-SHA256(secret, "viewer\n<viewer>\n<expires>"))` — a distinct prefix, so one secret
 * signs two disjoint purposes.
 */

/** The cookie the media edge reads to bind a delivery token to the viewer. Mirrored app-side in
 * `src/modules/media/application/media-viewer-binding.ts`; the two must name the same cookie. */
export const MEDIA_VIEWER_COOKIE = "okkhor_media";

function base64urlFromBytes(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64urlToString(value: string): string | null {
  try {
    const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
    return atob(padded);
  } catch {
    return null;
  }
}

async function hmacSha256(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message));

  return base64urlFromBytes(new Uint8Array(mac));
}

/** Constant-time comparison; both operands are base64url of a fixed-length digest. */
export function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) {
    return false;
  }

  let mismatch = 0;
  for (let i = 0; i < a.length; i += 1) {
    mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }

  return mismatch === 0;
}

/** The token for `key` at `expires`, bound to `viewer` (`""` for unbound delivery). */
export function mediaDeliveryToken(
  key: string,
  expires: number,
  viewer: string,
  secret: string,
): Promise<string> {
  return hmacSha256(secret, `${key}\n${expires}\n${viewer}`);
}

/**
 * Verifies a signed viewer cookie, returning the `"<userId>:<deviceId>"` it carries or `null` when
 * it is absent, malformed, tampered with, or expired. A `null` result means "no bound viewer", which
 * the caller treats as the unbound token form.
 */
export async function verifyViewerCookie(
  value: string | null,
  secret: string,
  nowSeconds: number,
): Promise<string | null> {
  if (value === null) {
    return null;
  }

  const parts = value.split(".");
  if (parts.length !== 3) {
    return null;
  }

  const [expiresRaw, encoded, signature] = parts;
  const expires = Number.parseInt(expiresRaw, 10);
  if (!Number.isFinite(expires) || expires < nowSeconds) {
    return null;
  }

  const viewer = base64urlToString(encoded);
  if (viewer === null || viewer.length === 0) {
    return null;
  }

  const expected = await hmacSha256(secret, `viewer\n${viewer}\n${expires}`);

  return constantTimeEqual(expected, signature) ? viewer : null;
}

/** Reads one cookie value out of a `Cookie` request header, or `null` when it is not present. */
export function readCookie(cookieHeader: string | null, name: string): string | null {
  if (cookieHeader === null) {
    return null;
  }

  for (const part of cookieHeader.split(";")) {
    const separator = part.indexOf("=");
    if (separator === -1) {
      continue;
    }

    if (part.slice(0, separator).trim() === name) {
      return part.slice(separator + 1).trim();
    }
  }

  return null;
}
