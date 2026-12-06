import { NextRequest } from "next/server";

import { authErrorResponse } from "@/src/modules/identity/api/auth-http";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";
import { mediaErrorResponse, mediaJson } from "@/src/modules/media/api/media-http";
import { createBatch, listBatches } from "@/src/modules/media/application/media-service";

import { resolveMediaActor } from "../media-actor";

export const runtime = "nodejs";

/** The batch register: every batch with its asset counts. Administrators only. */
export async function GET(request: NextRequest) {
  try {
    const actor = await resolveMediaActor(request);
    const batches = await listBatches(actor);

    return mediaJson({ batches });
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error, request);
    }

    return mediaErrorResponse(error, request);
  }
}

/** Creates a batch and returns a presigned upload ticket per file. Administrators only. */
export async function POST(request: NextRequest) {
  try {
    const actor = await resolveMediaActor(request);
    const body = await request.json();
    const result = await createBatch(actor, body);

    return mediaJson(result, { status: 201 });
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error, request);
    }

    return mediaErrorResponse(error, request);
  }
}
