import type { NextRequest } from "next/server";

import { contentErrorResponse, contentJson } from "@/src/modules/content/api/content-http";
import { getPublishedItem } from "@/src/modules/content/application/content-service";
import { authErrorResponse } from "@/src/modules/identity/api/auth-http";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";
import { mediaErrorResponse } from "@/src/modules/media/api/media-http";
import { MediaError } from "@/src/modules/media/domain/media-errors";
import { summarizationErrorResponse } from "@/src/modules/summarization/api/summarization-http";
import { SummarizationError } from "@/src/modules/summarization/domain/summarization-errors";

import { resolveContentActor } from "../../content-actor";
import { updateItemWithSummary } from "../summarize-on-submit";

export const runtime = "nodejs";

export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const item = await getPublishedItem(id);

    return contentJson({ item });
  } catch (error) {
    return contentErrorResponse(error, request);
  }
}

export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const actor = await resolveContentActor(request);
    const { id } = await context.params;
    const body = await request.json();
    const { item, summary } = await updateItemWithSummary(actor, id, body);

    return contentJson(summary ? { item, summary } : { item });
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error, request);
    }

    if (error instanceof MediaError) {
      return mediaErrorResponse(error, request);
    }

    if (error instanceof SummarizationError) {
      return summarizationErrorResponse(error, request);
    }

    return contentErrorResponse(error, request);
  }
}
