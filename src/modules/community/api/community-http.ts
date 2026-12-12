import { NextRequest, NextResponse } from "next/server";

import { CommunityError } from "@/src/modules/community/domain/community-errors";
import { RateLimitError } from "@/src/modules/platform/application/api-rate-limit";
import { apiErrorResponse } from "@/src/shared/http/api-error";

export function communityJson(data: unknown, init?: ResponseInit) {
  return NextResponse.json(data, init);
}

/**
 * The community write routes also run the general API throttle, so a `RateLimitError` (429) must map
 * through the same envelope as a `CommunityError` rather than falling into the unknown-500 branch.
 */
export function communityErrorResponse(error: unknown, request?: NextRequest) {
  return apiErrorResponse(error, request, {
    label: "community",
    isDomainError: (candidate): candidate is CommunityError | RateLimitError =>
      candidate instanceof CommunityError || candidate instanceof RateLimitError,
    validationCode: "COMMUNITY_VALIDATION_FAILED",
    unknownCode: "COMMUNITY_UNKNOWN",
    unknownMessage: "Unexpected community service failure.",
  });
}
