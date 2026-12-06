import { NextRequest } from "next/server";

import { contentErrorResponse, contentJson } from "@/src/modules/content/api/content-http";
import { listItemsForReview } from "@/src/modules/content/application/content-service";
import { authErrorResponse } from "@/src/modules/identity/api/auth-http";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";

import { resolveContentActor } from "../content-actor";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  try {
    const actor = await resolveContentActor(request);
    const status = request.nextUrl.searchParams.get("status") ?? undefined;
    const items = await listItemsForReview(actor, status);

    return contentJson({ items });
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error, request);
    }

    return contentErrorResponse(error, request);
  }
}
