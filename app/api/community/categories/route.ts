import type { NextRequest } from "next/server";

import { listDistinctCategories } from "@/src/modules/community/application/community-service";
import { authErrorResponse } from "@/src/modules/identity/api/auth-http";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";

import { resolveCommunityActor } from "../community-actor";

export const runtime = "nodejs";

/** The members-only category index (`topic-browse-slice.md` §7). Authorized, never cached. */
export async function GET(request: NextRequest) {
  try {
    await resolveCommunityActor(request);
    const categories = await listDistinctCategories();

    return Response.json({ categories }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error, request);
    }

    throw error;
  }
}
