import type { NextRequest } from "next/server";

import { contentErrorResponse, contentJson } from "@/src/modules/content/api/content-http";
import { restoreContentItem } from "@/src/modules/content/application/content-service";
import { authErrorResponse } from "@/src/modules/identity/api/auth-http";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";

import { resolveContentActor } from "../../../content-actor";

export const runtime = "nodejs";

/**
 * Undoes a creator trash inside the ~30-day window. A staff takedown is not restorable, so the
 * terminal `removed` state stays terminal (spec §5.1, §5.4).
 */
export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const actor = await resolveContentActor(request);
    const { id } = await context.params;
    const item = await restoreContentItem(actor, id);

    return contentJson({ item });
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error, request);
    }

    return contentErrorResponse(error, request);
  }
}
