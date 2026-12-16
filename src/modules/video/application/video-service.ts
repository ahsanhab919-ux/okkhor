import { randomUUID } from "node:crypto";

import { ZodError } from "zod";

import { canManageVideo } from "@/src/modules/video/domain/video-authorization";
import { DEFAULT_VIDEO_STATUS } from "@/src/modules/video/domain/video-config";
import { VideoError } from "@/src/modules/video/domain/video-errors";
import {
  advanceVideoProductionSchema,
  createVideoProductionSchema,
  type AdvanceVideoProductionPayload,
  type CreateVideoProductionPayload,
} from "@/src/modules/video/domain/video-schemas";
import type {
  AdvanceProductionInput,
  CreateProductionInput,
  VideoActor,
  VideoProduction,
  VideoStatusCount,
} from "@/src/modules/video/domain/video-types";
import { getVideoRepository } from "@/src/modules/video/infrastructure/video-repository";

function parseVideoSchema<T>(schema: { parse: (value: unknown) => T }, value: unknown): T {
  try {
    return schema.parse(value);
  } catch (error) {
    if (error instanceof ZodError) {
      const detail = error.issues[0]?.message || "Video request failed validation.";
      throw new VideoError(detail, "VIDEO_VALIDATION_FAILED", 400);
    }

    throw error;
  }
}

/**
 * Production administration is administrator-only. The endpoints and pages still gate on the role,
 * but the service re-checks it so no use case can be reached without it (`video-studio-slice.md` §7).
 */
function requireVideoManager(actor: VideoActor): void {
  if (!canManageVideo(actor.claims)) {
    throw new VideoError("Only a media manager can manage video productions.", "VIDEO_FORBIDDEN", 403);
  }
}

/** Validates a compose payload, converting a schema failure into a 400 `VIDEO_VALIDATION_FAILED`. */
export function parseCreateVideoProductionInput(input: unknown): CreateVideoProductionPayload {
  return parseVideoSchema(createVideoProductionSchema, input);
}

/** Validates a transition payload, converting a schema failure into a 400 `VIDEO_VALIDATION_FAILED`. */
export function parseAdvanceVideoProductionInput(input: unknown): AdvanceVideoProductionPayload {
  return parseVideoSchema(advanceVideoProductionSchema, input);
}

/** Lists the video productions. Administrator-only. */
export async function listVideoProductions(actor: VideoActor): Promise<VideoProduction[]> {
  requireVideoManager(actor);

  return getVideoRepository().listProductions();
}

/**
 * How many productions sit in each status — an exact `COUNT(*) … GROUP BY status`. The studio tallies
 * its in-production/published figures from this rather than counting the (bounded) list in memory
 * (audit D7). Administrator-only.
 */
export async function countVideoProductionsByStatus(actor: VideoActor): Promise<VideoStatusCount[]> {
  requireVideoManager(actor);

  return getVideoRepository().countProductionsByStatus();
}

/**
 * Composes a new video production. It is stamped with its creator, a fresh id, the queued status,
 * and the create/update time, then persisted (`video-studio-slice.md` §6).
 */
export async function createVideoProduction(actor: VideoActor, input: CreateProductionInput): Promise<VideoProduction> {
  requireVideoManager(actor);

  const parsed = parseCreateVideoProductionInput(input);
  const timestamp = new Date().toISOString();
  const production: VideoProduction = {
    id: randomUUID(),
    title: parsed.title,
    language: parsed.language,
    format: parsed.format,
    status: DEFAULT_VIDEO_STATUS,
    createdBy: actor.id,
    createdAt: timestamp,
    updatedAt: timestamp,
  };

  return getVideoRepository().createProduction(production);
}

/**
 * Advances a production's status (queued → in_production → published). Administrator-only; an
 * unknown production id is a 404 rather than a silent no-op (`video-studio-slice.md` §6).
 */
export async function setVideoProductionStatus(
  actor: VideoActor,
  input: AdvanceProductionInput,
): Promise<VideoProduction> {
  requireVideoManager(actor);

  const parsed = parseAdvanceVideoProductionInput(input);
  const updated = await getVideoRepository().updateProductionStatus(
    parsed.id,
    parsed.status,
    new Date().toISOString(),
  );

  if (!updated) {
    throw new VideoError("That video production does not exist.", "VIDEO_NOT_FOUND", 404);
  }

  return updated;
}
