import type { NextRequest } from "next/server";

import { hasScope } from "@/src/modules/identity/domain/staff-authorization";
import { getSharedPostgresPool } from "@/src/modules/platform/infrastructure/postgres-config";
import { VideoError } from "@/src/modules/video/domain/video-errors";
import { authErrorResponse } from "@/src/modules/identity/api/auth-http";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";
import {
  createVideoProduction,
  setVideoProductionStatus,
} from "@/src/modules/video/application/video-service";
import { videoErrorResponse, videoJson } from "@/src/modules/video/api/video-http";

import { resolveVideoActor } from "./video-actor";

export const runtime = "nodejs";

/**
 * Composes a new video production. Administrator-only; the production is stamped with the caller's
 * id as its creator and starts as queued (`video-studio-slice.md` §6).
 */
export async function POST(request: NextRequest) {
  try {
    const actor = await resolveVideoActor(request);
    const body = await request.json();
    const production = await createVideoProduction(actor, body);

    return videoJson({ production }, { status: 201 });
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error, request);
    }

    return videoErrorResponse(error, request);
  }
}

/**
 * Advances a production's status (queued → in_production → published). Administrator-only
 * (`video-studio-slice.md` §6).
 */
export async function PATCH(request: NextRequest) {
  try {
    const actor = await resolveVideoActor(request);
    const body = await request.json();
    const production = await setVideoProductionStatus(actor, body);

    return videoJson({ production });
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error, request);
    }

    return videoErrorResponse(error, request);
  }
}

/** Deletes a video production record by `?id=...`. Administrator (`media-manager`) only. */
export async function DELETE(request: NextRequest) {
  try {
    const actor = await resolveVideoActor(request);
    if (!hasScope(actor.claims, "media-manager")) {
      throw new VideoError("Only a media manager can delete productions.", "VIDEO_FORBIDDEN", 403);
    }
    const id = request.nextUrl.searchParams.get("id")?.trim() ?? "";
    if (!id) {
      throw new VideoError("id query parameter is required.", "VIDEO_VALIDATION_FAILED", 400);
    }
    const pool = getSharedPostgresPool();
    const res = await pool.query(`DELETE FROM video_productions WHERE id = $1`, [id]);
    if (res.rowCount === 0) {
      throw new VideoError("Video production not found.", "VIDEO_NOT_FOUND", 404);
    }
    return videoJson({ ok: true, id });
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error, request);
    }
    return videoErrorResponse(error, request);
  }
}
