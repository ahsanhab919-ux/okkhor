import { createHmac } from "node:crypto";

/**
 * Viewer binding for paid HLS delivery (`M8`). A members-only segment token is signed with the
 * viewer the signed viewer cookie carries, so a copied playlist URL is worthless on another device:
 * the media edge recomputes the token from the requester's own cookie and refuses a mismatch.
 *
 * The cookie value is `"<expires>.<base64url(viewer)>.<signature>"`, where the signature is
 * `base64url(HMAC-SHA256(secret, "viewer\n<viewer>\n<expires>"))` — the exact form the media-edge
 * Worker verifies (`workers/media-edge/src/media-token.ts`). The `viewer` prefix keeps this HMAC
 * disjoint from the delivery token's `${key}\n${expires}\n${viewer}` form signed with the same
 * secret. `now` is injectable so the value is deterministic under test.
 */

/** Mirrors `MEDIA_VIEWER_COOKIE` in the media-edge Worker; the two sides must name the same cookie. */
export const MEDIA_VIEWER_COOKIE = "okkhor_media";

/** A binding cookie outlives one episode watch; it is refreshed on every bound playlist response. */
export const MEDIA_VIEWER_COOKIE_TTL_SECONDS = 60 * 60 * 12;

/** The `"<userId>:<deviceId>"` value a delivery token and its cookie are bound to (`deviceId` may be blank). */
export function viewerBindingValue(userId: string, deviceId?: string): string {
  return `${userId}:${deviceId ?? ""}`;
}

/** Signs a viewer binding into a cookie value the media edge can verify. */
export function createViewerBindingCookie(
  viewer: string,
  secret: string,
  ttlSeconds: number,
  now: number = Date.now(),
): string {
  const expiresAt = Math.floor(now / 1000) + ttlSeconds;
  const signature = createHmac("sha256", secret).update(`viewer\n${viewer}\n${expiresAt}`).digest("base64url");
  const encoded = Buffer.from(viewer, "utf8").toString("base64url");

  return `${expiresAt}.${encoded}.${signature}`;
}
