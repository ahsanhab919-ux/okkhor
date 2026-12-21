import { NextRequest } from "next/server";

import { communityErrorResponse, communityJson } from "@/src/modules/community/api/community-http";
import { setThreadVote } from "@/src/modules/community/application/community-service";
import { authErrorResponse } from "@/src/modules/identity/api/auth-http";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";
import { enforceApiRateLimitResponse } from "@/src/modules/platform/application/api-rate-limit";

import { resolveCommunityActor } from "../../../community-actor";

export const runtime = "nodejs";

/**
 * A member records, changes, or clears their vote on a thread. Role-free, like posting; the caller
 * sends the intended final state, so the write is idempotent (`community-ranking-slice.md` Â§5).
 */
export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const actor = await resolveCommunityActor(request);
    const limited = await enforceApiRateLimitResponse("write", actor.id);
    if (limited) return limited;
    const { id } = await context.params;
    const body = await request.json();
    const vote = await setThreadVote(actor, id, body);

    return communityJson({ vote });
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error, request);
    }

    return communityErrorResponse(error, request);
  }
}
