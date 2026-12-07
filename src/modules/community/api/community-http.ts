import { NextRequest, NextResponse } from "next/server";

import { CommunityError } from "@/src/modules/community/domain/community-errors";
import { apiErrorResponse } from "@/src/shared/http/api-error";

export function communityJson(data: unknown, init?: ResponseInit) {
  return NextResponse.json(data, init);
}

export function communityErrorResponse(error: unknown, request?: NextRequest) {
  return apiErrorResponse(error, request, {
    label: "community",
    isDomainError: (candidate): candidate is CommunityError => candidate instanceof CommunityError,
    validationCode: "COMMUNITY_VALIDATION_FAILED",
    unknownCode: "COMMUNITY_UNKNOWN",
    unknownMessage: "Unexpected community service failure.",
  });
}
