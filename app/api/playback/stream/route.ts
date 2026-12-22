import type { NextRequest } from "next/server";

import { getPublishedEpisode } from "@/src/modules/episodes/application/episode-service";
import { EpisodeError } from "@/src/modules/episodes/domain/episode-errors";
import { admitPlaybackStream } from "@/src/modules/experience/application/playback-gate";
import { authErrorResponse } from "@/src/modules/identity/api/auth-http";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";
import { enforceApiRateLimitResponse } from "@/src/modules/platform/application/api-rate-limit";
import {
  playbackStreamErrorResponse,
  playbackStreamJson,
} from "@/src/modules/playback-streams/api/playback-stream-http";
import {
  heartbeatStream,
  parseOpenStreamInput,
} from "@/src/modules/playback-streams/application/playback-stream-service";
import { PlaybackStreamError } from "@/src/modules/playback-streams/domain/playback-stream-errors";

import { resolveAccountActor } from "../../account/account-actor";

export const runtime = "nodejs";

/**
 * Opens or heartbeats a playback stream and enforces the tier gates (`§4.5-1/2`). A body naming only
 * an `episodeId` opens (after the device-type and concurrency gates); a body that also names a
 * `streamId` refreshes that stream's heartbeat. The device is taken from the cookie, never the body.
 */
export async function POST(request: NextRequest) {
  try {
    const actor = await resolveAccountActor(request);
    const limited = await enforceApiRateLimitResponse("playerWrite", actor.id);
    if (limited) return limited;
    const input = parseOpenStreamInput(await request.json());
    const streamActor = { id: actor.id, roles: actor.roles };

    if (input.streamId) {
      const stream = await heartbeatStream(streamActor, input.streamId);

      if (!stream) {
        throw new PlaybackStreamError("The stream is no longer open.", "PLAYBACK_STREAM_NOT_FOUND", 404);
      }

      return playbackStreamJson({ streamId: stream.id }, { status: 200 });
    }

    // A draft or unknown episode must never open a stream (composition-root concern).
    try {
      await getPublishedEpisode(input.episodeId);
    } catch (error) {
      if (error instanceof EpisodeError) {
        throw new PlaybackStreamError("The episode was not found.", "PLAYBACK_STREAM_NOT_FOUND", 404);
      }

      throw error;
    }

    const authorization = await admitPlaybackStream({
      userId: actor.id,
      episodeId: input.episodeId,
      deviceId: actor.deviceId,
    });

    if (!authorization.admitted) {
      const status = authorization.denied === "concurrency" ? 409 : 403;

      return playbackStreamJson(
        {
          denied: authorization.denied,
          upgradeTo: authorization.upgradeTo,
          activeStreams: authorization.activeStreams,
        },
        { status },
      );
    }

    return playbackStreamJson({ streamId: authorization.streamId }, { status: 201 });
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error, request);
    }

    return playbackStreamErrorResponse(error, request);
  }
}
