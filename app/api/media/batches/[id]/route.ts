import type { NextRequest } from "next/server";

import { authErrorResponse } from "@/src/modules/identity/api/auth-http";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";
import { mediaErrorResponse, mediaJson } from "@/src/modules/media/api/media-http";
import { discardBatch, getBatchDetail, publishBatch } from "@/src/modules/media/application/media-service";
import { MediaError } from "@/src/modules/media/domain/media-errors";

import { resolveMediaActor } from "../../media-actor";

export const runtime = "nodejs";

/** One batch together with its assets — the workbench detail read. Administrators only. */
export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const actor = await resolveMediaActor(request);
    const { id } = await context.params;
    const detail = await getBatchDetail(actor, id);

    return mediaJson(detail);
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error, request);
    }

    return mediaErrorResponse(error, request);
  }
}

/**
 * The batch lifecycle decision: `published` accepts the uploaded assets, `discarded` abandons the
 * batch. `updatedAt` is the value the client last read, used for the concurrency check.
 */
export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const actor = await resolveMediaActor(request);
    const { id } = await context.params;
    const body = (await request.json()) as { status?: unknown; updatedAt?: unknown };
    const updatedAt = typeof body.updatedAt === "string" ? body.updatedAt : undefined;

    if (!updatedAt) {
      throw new MediaError("The batch's last-read updatedAt is required.", "MEDIA_VALIDATION_FAILED", 400);
    }

    if (body.status === "published") {
      return mediaJson({ batch: await publishBatch(actor, id, updatedAt) });
    }

    if (body.status === "discarded") {
      return mediaJson({ batch: await discardBatch(actor, id, updatedAt) });
    }

    throw new MediaError(
      "A batch status change must be published or discarded.",
      "MEDIA_VALIDATION_FAILED",
      400,
    );
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error, request);
    }

    return mediaErrorResponse(error, request);
  }
}
