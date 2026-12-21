import { NextRequest } from "next/server";

import { authErrorResponse } from "@/src/modules/identity/api/auth-http";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";
import { mediaErrorResponse, mediaJson } from "@/src/modules/media/api/media-http";
import { createBatch, listBatches } from "@/src/modules/media/application/media-service";
import { enforceApiRateLimitResponse } from "@/src/modules/platform/application/api-rate-limit";

import { resolveMediaActor } from "../media-actor";

export const runtime = "nodejs";

/** The batch register: the newest batches with their asset counts, capped at a page size. Administrators only. */
export async function GET(request: NextRequest) {
  try {
    const actor = await resolveMediaActor(request);
    const limitParam = request.nextUrl.searchParams.get("limit");
    const limit = limitParam ? Number.parseInt(limitParam, 10) : undefined;
    const batches = await listBatches(actor, { limit });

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
    const limited = await enforceApiRateLimitResponse("upload", actor.id);
    if (limited) return limited;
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
