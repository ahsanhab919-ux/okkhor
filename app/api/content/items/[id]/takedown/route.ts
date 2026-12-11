import type { NextRequest } from "next/server";

import { contentErrorResponse, contentJson } from "@/src/modules/content/api/content-http";
import { removeContentItem } from "@/src/modules/content/application/content-service";
import { authErrorResponse } from "@/src/modules/identity/api/auth-http";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";

import { resolveContentActor } from "../../../content-actor";

export const runtime = "nodejs";

/**
 * The administrator takedown: an immediate, permanent removal of any item for copyright, abuse, or
 * any other policy violation. A stated reason is required and recorded in the immutable audit
 * ledger.
 */
export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const actor = await resolveContentActor(request);
    const { id } = await context.params;
    const body = (await request.json()) as unknown;
    const item = await removeContentItem(actor, id, body);

    return contentJson({ item });
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error, request);
    }

    return contentErrorResponse(error, request);
  }
}
