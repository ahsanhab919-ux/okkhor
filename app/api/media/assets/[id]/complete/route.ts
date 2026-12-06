import type { NextRequest } from "next/server";

import { authErrorResponse } from "@/src/modules/identity/api/auth-http";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";
import { mediaErrorResponse, mediaJson } from "@/src/modules/media/api/media-http";
import { completeAssetUpload } from "@/src/modules/media/application/media-service";

import { resolveMediaActor } from "../../../media-actor";

export const runtime = "nodejs";

/**
 * Confirms an asset's direct-to-storage upload: the service reads the object back and marks the
 * asset `uploaded` (or `failed`). Administrators only.
 */
export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const actor = await resolveMediaActor(request);
    const { id } = await context.params;
    const asset = await completeAssetUpload(actor, id);

    return mediaJson({ asset });
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error, request);
    }

    return mediaErrorResponse(error, request);
  }
}
