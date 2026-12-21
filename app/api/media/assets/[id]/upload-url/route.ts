import type { NextRequest } from "next/server";

import { authErrorResponse } from "@/src/modules/identity/api/auth-http";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";
import { mediaErrorResponse, mediaJson } from "@/src/modules/media/api/media-http";
import { reissueAssetUpload } from "@/src/modules/media/application/media-service";
import { enforceApiRateLimitResponse } from "@/src/modules/platform/application/api-rate-limit";

import { resolveMediaActor } from "../../../media-actor";

export const runtime = "nodejs";

/**
 * Re-issues the presigned `PUT` for an asset whose upload stalled or failed, so the browser can
 * retry without starting a new batch. Administrators only.
 */
export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const actor = await resolveMediaActor(request);
    const limited = await enforceApiRateLimitResponse("upload", actor.id);
    if (limited) return limited;
    const { id } = await context.params;
    const upload = await reissueAssetUpload(actor, id);

    return mediaJson({ upload });
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error, request);
    }

    return mediaErrorResponse(error, request);
  }
}
