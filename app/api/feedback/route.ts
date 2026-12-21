import type { NextRequest } from "next/server";

import { feedbackErrorResponse, feedbackJson } from "@/src/modules/feedback/api/feedback-http";
import { submitFeedback } from "@/src/modules/feedback/application/feedback-service";
import { authErrorResponse } from "@/src/modules/identity/api/auth-http";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";
import { enforceApiRateLimitResponse } from "@/src/modules/platform/application/api-rate-limit";

import { resolveFeedbackActor } from "./feedback-actor";

export const runtime = "nodejs";

/**
 * Records the caller's feedback. Any authenticated member may submit; the submission is private to
 * the member and no queue consumes it yet (`feedback-slice.md` Â§6).
 */
export async function POST(request: NextRequest) {
  try {
    const actor = await resolveFeedbackActor(request);
    const limited = await enforceApiRateLimitResponse("feedback", actor.id);
    if (limited) return limited;
    const body = await request.json();
    const submission = await submitFeedback(actor, body);

    return feedbackJson({ submission }, { status: 201 });
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error, request);
    }

    return feedbackErrorResponse(error, request);
  }
}
