import { SignJWT, importPKCS8 } from "jose";

import { resolveStreamConfig, type StreamConfig } from "@/src/modules/media/domain/media-config";

/**
 * The `videoProvider` key an episode carries when its video is hosted on Cloudflare Stream (hybrid
 * spec D2). Mirrors `HLS_VIDEO_PROVIDER` for the R2 lane.
 */
export const STREAM_VIDEO_PROVIDER = "stream";

/**
 * How long a minted playback token lives. Stream refuses a token whose `exp` is more than 24 h out
 * ("Cannot be greater than 24 hours in the future from when the token is signed"); an hour keeps a
 * copied token short-lived while comfortably outlasting a viewing session.
 */
export const STREAM_TOKEN_TTL_SECONDS = 60 * 60;

type MintStreamTokenOptions = {
  /** Defaults to `resolveStreamConfig()`; pass explicitly in tests. */
  config?: StreamConfig;
  ttlSeconds?: number;
  /** Injectable clock (ms), so the token is deterministic under test. */
  now?: number;
};

/**
 * Mints a Cloudflare Stream playback token (hybrid spec D8). The token is an RS256 JWT whose `sub` is
 * the video uid, self-signed with the account's Stream signing key — no round trip to Cloudflare. It
 * carries **no** resolution claim, which is exactly why a free sample cannot live on this lane
 * (`§4.1`). The API token and signing key stay in `config` and are never returned.
 */
export async function mintStreamToken(
  videoUid: string,
  options: MintStreamTokenOptions = {},
): Promise<string> {
  const config = options.config ?? resolveStreamConfig();

  if (!config) {
    throw new Error("Cloudflare Stream is not configured.");
  }

  const ttlSeconds = options.ttlSeconds ?? STREAM_TOKEN_TTL_SECONDS;
  const now = Math.floor((options.now ?? Date.now()) / 1000);
  const key = await importPKCS8(config.signingKey, "RS256");

  return new SignJWT({ kid: config.signingKeyId })
    .setProtectedHeader({ alg: "RS256", kid: config.signingKeyId })
    .setSubject(videoUid)
    .setIssuedAt(now)
    .setNotBefore(now)
    .setExpirationTime(now + ttlSeconds)
    .sign(key);
}
