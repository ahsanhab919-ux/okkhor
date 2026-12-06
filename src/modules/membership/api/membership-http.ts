import { NextRequest, NextResponse } from "next/server";

import { MembershipError } from "../domain/membership-errors";
import { apiErrorResponse } from "@/src/shared/http/api-error";

export function membershipJson(body: unknown, init?: { status?: number }) {
  return NextResponse.json(body, { status: init?.status ?? 200 });
}

export function membershipErrorResponse(error: unknown, request?: NextRequest) {
  return apiErrorResponse(error, request, {
    label: "membership",
    isDomainError: (candidate): candidate is MembershipError => candidate instanceof MembershipError,
    validationCode: "MEMBERSHIP_VALIDATION_FAILED",
    unknownCode: "MEMBERSHIP_UNKNOWN",
    unknownMessage: "Unexpected membership service failure.",
  });
}
