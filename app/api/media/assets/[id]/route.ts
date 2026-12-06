import type { NextRequest } from "next/server";

import { authErrorResponse } from "@/src/modules/identity/api/auth-http";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";
import { mediaErrorResponse, mediaJson } from "@/src/modules/media/api/media-http";
import { updateAssetMapping } from "@/src/modules/media/application/media-service";

import { resolveMediaActor } from "../../media-actor";

export const runtime = "nodejs";

/** Corrects an asset's mapping — its kind and tags — while its batch is still a draft. */
export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const actor = await resolveMediaActor(request);
    const { id } = await context.params;
    const body = await request.json();
    const asset = await updateAssetMapping(actor, id, body);

    return mediaJson({ asset });
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error, request);
    }

    return mediaErrorResponse(error, request);
  }
}
