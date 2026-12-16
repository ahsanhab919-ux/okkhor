import { createHmac } from "node:crypto";

import type { PlaylistSigner } from "@/src/modules/media/application/hls-playlist";
import {
  resolveMediaDeliveryConfig,
  type MediaDeliveryConfig,
} from "@/src/modules/media/domain/media-config";
import type { ObjectStore } from "@/src/modules/media/domain/media-types";

type CdnDeliveryConfig = Extract<MediaDeliveryConfig, { mode: "cdn" }>;

/**
 * Builds a short-lived CDN delivery URL for a storage key. The token is an HMAC-SHA256 over
 * `<key>\n<expiry>\n<viewer>`, so it is bound to exactly one object, one expiry, **and one viewer**
 * (`M8`): a copied URL is worthless on another device, because the edge recomputes the token from
 * the requester's own signed viewer cookie. `viewer` is `""` for unbound (free) delivery. The
 * Cloudflare edge in front of the R2 bucket recomputes the signature with the shared secret and
 * refuses (403) on a mismatch or an expired token **before** it reads R2 — so paid bytes are cached
 * at the edge but never served without a live, broker-issued signature. `now` is injectable so the
 * token is deterministic under test.
 */
export function buildCdnDeliveryUrl(
  config: CdnDeliveryConfig,
  key: string,
  ttlSeconds: number,
  now: number = Date.now(),
  viewer = "",
): string {
  const expiresAt = Math.floor(now / 1000) + ttlSeconds;
  const signature = createHmac("sha256", config.tokenSecret)
    .update(`${key}\n${expiresAt}\n${viewer}`)
    .digest("base64url");
  const encodedKey = key
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");

  return `${config.baseUrl}/${encodedKey}?expires=${expiresAt}&signature=${signature}`;
}

/**
 * The signer both HLS brokers use for their variant and segment URIs (`§4.2`). It is the single seam
 * that decides whether paid bytes traverse the Cloudflare CDN edge or the R2 S3 origin: with a CDN
 * delivery host configured it emits a token-signed edge URL, otherwise it falls back to a direct
 * presigned R2 GET. Keeping the choice here leaves the membership gate, the per-rendition broker, and
 * the fault boundary untouched — only the URI's host changes.
 *
 * `viewer` (`M8`) is the `"<userId>:<deviceId>"` a members-only delivery is bound to; a free sample
 * passes `undefined` and is delivered unbound (`""`), so it plays on any device the plan allows. It
 * only affects the CDN branch — a presigned R2 GET is already a single-object, short-lived URL.
 */
export function createHlsDeliverySigner(
  store: ObjectStore,
  ttlSeconds: number,
  viewer?: string,
): PlaylistSigner {
  const config = resolveMediaDeliveryConfig();

  if (config.mode === "cdn") {
    return async (key) => buildCdnDeliveryUrl(config, key, ttlSeconds, Date.now(), viewer ?? "");
  }

  return async (key) => (await store.presignGet(key, ttlSeconds)).url;
}
