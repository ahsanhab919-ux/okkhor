import type { NextRequest } from "next/server";

import { contentErrorResponse, contentJson } from "@/src/modules/content/api/content-http";
import { correctPublishedNotes } from "@/src/modules/content/application/content-service";
import { authErrorResponse } from "@/src/modules/identity/api/auth-http";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";

import { resolveContentActor } from "../../../content-actor";

export const runtime = "nodejs";

/**
 * The narrow post-publish correction (`§4.9`): a `content-review` holder fixes the editorial notes
 * and the paper link on a `published` item without reopening full review (US-12.7). The item stays
 * published — only the corrected fields, `updatedBy`, and `updatedAt` change. Correcting an item
 * that is not published is refused with `CONTENT_CONFLICT`, and a non-reviewer with
 * `CONTENT_FORBIDDEN`.
 */
export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const actor = await resolveContentActor(request);
    const { id } = await context.params;
    const body = await request.json();
    const item = await correctPublishedNotes(actor, id, body);

    return contentJson({ item });
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error, request);
    }

    return contentErrorResponse(error, request);
  }
}
