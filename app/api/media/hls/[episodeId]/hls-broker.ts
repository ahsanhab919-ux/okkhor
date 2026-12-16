import { NextResponse, type NextRequest } from "next/server";

import {
  authorizePlayback,
  playbackDenialResponse,
} from "@/app/api/media/playback-authorization";
import type { Episode } from "@/src/modules/episodes/domain/episode-types";
import { hashDeviceId } from "@/src/modules/identity/domain/auth-devices";
import { DEVICE_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { FREE_SAMPLE_MAX_HEIGHT, HLS_VIDEO_PROVIDER } from "@/src/modules/media/application/hls-playlist";
import {
  createViewerBindingCookie,
  MEDIA_VIEWER_COOKIE,
  MEDIA_VIEWER_COOKIE_TTL_SECONDS,
  viewerBindingValue,
} from "@/src/modules/media/application/media-viewer-binding";
import {
  resolveMediaDeliveryConfig,
  resolveMediaViewerCookieDomain,
} from "@/src/modules/media/domain/media-config";
import { MediaError } from "@/src/modules/media/domain/media-errors";
import { logMediaEvent } from "@/src/modules/media/infrastructure/media-log";

/** The one provider this lane serves. */
const HLS_PROVIDERS: readonly string[] = [HLS_VIDEO_PROVIDER];

/**
 * Long enough to watch one episode; short enough that a copied playlist expires quickly. Deliberately
 * much shorter than the old four hours (`M8`): the player re-brokers on a 403, so a tighter window
 * narrows the replay surface without disrupting playback.
 */
export const SIGNED_SEGMENT_TTL_SECONDS = 60 * 60;

export type AuthorizedHlsContext =
  | {
      ok: true;
      episode: Episode;
      basePrefix: string;
      maxHeight: number;
      /**
       * The `"<userId>:<deviceId>"` a members-only delivery is bound to (`M8`), or `undefined` for a
       * free sample (unbound delivery). Threaded into the delivery signer and the viewer cookie.
       */
      viewerBinding?: string;
    }
  | { ok: false; response: NextResponse };

export function hlsNotFound(): NextResponse {
  return new NextResponse("HLS playlist not found.", { status: 404 });
}

export function hlsPlaylistResponse(playlist: string): NextResponse {
  return new NextResponse(playlist, {
    status: 200,
    headers: {
      "content-type": "application/vnd.apple.mpegurl",
      "cache-control": "private, no-store",
    },
  });
}

/** The controlled response for a delivery fault — a response the player can act on (`§4.2`). */
export function hlsDeliveryUnavailable(): NextResponse {
  return new NextResponse("Video delivery is temporarily unavailable.", {
    status: 503,
    headers: { "retry-after": "5", "cache-control": "private, no-store" },
  });
}

/**
 * Binds a members-only playlist response to its viewer (`M8`): sets the signed `okkhor_media` cookie
 * the media edge reads to recompute a bound delivery token, so a copied segment URL fails on any
 * other device. A free sample (no `viewerBinding`) is delivered unbound, so nothing is set. The
 * cookie is only meaningful when delivery traverses the CDN edge — under direct R2 presign there is
 * no edge to verify it, so the response is returned untouched.
 */
export function applyViewerBinding(
  response: NextResponse,
  viewerBinding: string | undefined,
): NextResponse {
  const config = resolveMediaDeliveryConfig();

  if (!viewerBinding || config.mode !== "cdn") {
    return response;
  }

  const domain = resolveMediaViewerCookieDomain();

  response.cookies.set({
    name: MEDIA_VIEWER_COOKIE,
    value: createViewerBindingCookie(viewerBinding, config.tokenSecret, MEDIA_VIEWER_COOKIE_TTL_SECONDS),
    httpOnly: true,
    // The player fetches paid segments cross-origin from the media host, so the cookie must travel
    // on a cross-origin subresource request: `SameSite=None; Secure` (production is HTTPS). The
    // registrable-domain scope (`MEDIA_VIEWER_COOKIE_DOMAIN`) is what makes it a sibling-subdomain
    // cookie rather than a host-only one.
    sameSite: "none",
    secure: true,
    path: "/",
    maxAge: MEDIA_VIEWER_COOKIE_TTL_SECONDS,
    ...(domain ? { domain } : {}),
  });

  return response;
}

/**
 * Wraps a broker route body so no external failure leaks a raw 500 (`D1`, `§4.2`). A missing
 * object stays a 404; any other throw (an R2 5xx, a timeout, an unknown error) becomes a 503 the
 * player can retry against, logged once as `hls_upstream_error`.
 */
export async function withDeliveryFaultBoundary(
  context: { episodeId: string; rendition?: string },
  handler: () => Promise<NextResponse>,
): Promise<NextResponse> {
  const startedAt = Date.now();

  try {
    return await handler();
  } catch (error) {
    const missing = error instanceof MediaError && error.code === "MEDIA_OBJECT_MISSING";

    logMediaEvent(missing ? "hls_missing" : "hls_upstream_error", {
      ...context,
      durationMs: Date.now() - startedAt,
      level: missing ? "warn" : "error",
      message: error instanceof Error ? error.message : String(error),
    });

    return missing ? hlsNotFound() : hlsDeliveryUnavailable();
  }
}

/**
 * The HLS lane's gate: the shared `authorizePlayback` verdict, mapped to the lane's responses and
 * events. The member/concurrency rule lives once, in `authorizePlayback`; this only adds the HLS
 * presentation (a 404 for a non-HLS episode, `hls_*` logging) and the storage prefix the broker
 * needs.
 */
export async function authorizeHlsEpisode(
  request: NextRequest,
  episodeId: string,
): Promise<AuthorizedHlsContext> {
  const auth = await authorizePlayback(request, episodeId, HLS_PROVIDERS);

  if (!auth.ok) {
    if (auth.reason === "missing") {
      logMediaEvent("hls_missing", { episodeId, level: "warn" });
      return { ok: false, response: hlsNotFound() };
    }

    logMediaEvent("hls_denied", { episodeId, level: "warn" });
    return { ok: false, response: playbackDenialResponse(auth.reason) };
  }

  const reference = auth.episode.videoReference as string;
  const basePrefix = reference.slice(0, reference.lastIndexOf("/"));

  // Server-side quality ceiling (`M6`/`M7`): a free sample never advertises the paid 1080p rung, and
  // a members-only title is capped to the viewer's plan (`maxVideoHeight`). Both lanes consult this
  // one cap, so a rendition requested directly cannot exceed what the tier allows.
  const maxHeight =
    auth.episode.accessLevel === "free"
      ? FREE_SAMPLE_MAX_HEIGHT
      : auth.viewer.maxVideoHeight ?? FREE_SAMPLE_MAX_HEIGHT;

  // Viewer binding (`M8`): a members-only delivery is bound to the member and the device behind the
  // device cookie, so a copied segment URL fails on another device. The raw device token never
  // leaves the app — only its hash is embedded, and only inside an HMAC-signed cookie. A free title
  // stays unbound so the sample plays on any device.
  const rawDeviceToken = request.cookies.get(DEVICE_TOKEN_COOKIE)?.value;
  const viewerBinding =
    auth.episode.accessLevel === "members_only" && auth.viewer.userId
      ? viewerBindingValue(
          auth.viewer.userId,
          rawDeviceToken ? hashDeviceId(rawDeviceToken) : undefined,
        )
      : undefined;

  return { ok: true, episode: auth.episode, basePrefix, maxHeight, viewerBinding };
}
