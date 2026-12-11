import { NextResponse, type NextRequest } from "next/server";

import { authorizePlayback, playbackDenialResponse } from "@/app/api/media/playback-authorization";
import { mediaErrorResponse, mediaJson } from "@/src/modules/media/api/media-http";
import { mintStreamToken, STREAM_VIDEO_PROVIDER } from "@/src/modules/media/application/stream-token";
import { resolveStreamConfig } from "@/src/modules/media/domain/media-config";
import { MediaError } from "@/src/modules/media/domain/media-errors";
import { logMediaEvent } from "@/src/modules/media/infrastructure/media-log";

export const runtime = "nodejs";

const STREAM_PROVIDERS: readonly string[] = [STREAM_VIDEO_PROVIDER];

/**
 * Mints a short-lived Cloudflare Stream playback token for a gated episode (hybrid spec D8, `§6.5`).
 * The token is scoped to the episode's Stream uid and returned on its own — the Stream API token and
 * signing key never leave the server (`§2.7`, §12 item 4).
 */
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ episodeId: string }> },
) {
  const { episodeId } = await context.params;

  const auth = await authorizePlayback(request, episodeId, STREAM_PROVIDERS);

  if (!auth.ok) {
    if (auth.reason === "missing") {
      logMediaEvent("stream_missing", { episodeId, level: "warn" });

      return mediaErrorResponse(
        new MediaError("Episode was not found.", "MEDIA_OBJECT_MISSING", 404),
        request,
      );
    }

    logMediaEvent("stream_denied", { episodeId, level: "warn" });

    return playbackDenialResponse(auth.reason);
  }

  const config = resolveStreamConfig();

  if (!config) {
    return mediaErrorResponse(
      new MediaError("Video delivery is temporarily unavailable.", "MEDIA_DELIVERY_UNAVAILABLE", 503),
      request,
    );
  }

  let token: string;

  try {
    token = await mintStreamToken(auth.episode.videoReference as string, { config });
  } catch (error) {
    // Token-mint failure is the controlled 503 of the §8 failure posture, with a retry hint.
    logMediaEvent("stream_upstream_error", {
      episodeId,
      level: "error",
      message: error instanceof Error ? error.message : String(error),
    });

    return new NextResponse("Video delivery is temporarily unavailable.", {
      status: 503,
      headers: { "retry-after": "5", "cache-control": "private, no-store" },
    });
  }

  logMediaEvent("stream_served", { episodeId });

  return mediaJson({ token, customerCode: config.customerCode });
}
