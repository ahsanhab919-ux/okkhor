import type { NextRequest } from "next/server";

import { authErrorResponse } from "@/src/modules/identity/api/auth-http";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";
import {
  playbackStreamErrorResponse,
  playbackStreamJson,
} from "@/src/modules/playback-streams/api/playback-stream-http";
import { releaseStream } from "@/src/modules/playback-streams/application/playback-stream-service";

import { resolveAccountActor } from "../../../account/account-actor";

export const runtime = "nodejs";

/** Releases a stream on stop/unload (`§4.4`). Idempotent: an already-closed stream returns `false`. */
export async function DELETE(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const actor = await resolveAccountActor(request);
    const { id } = await context.params;
    const released = await releaseStream({ id: actor.id, roles: actor.roles }, id);

    return playbackStreamJson({ released }, { status: 200 });
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error, request);
    }

    return playbackStreamErrorResponse(error, request);
  }
}
