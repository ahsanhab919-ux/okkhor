import { NextRequest, NextResponse } from "next/server";

import { CurriculumError } from "@/src/modules/curriculum/domain/curriculum-errors";
import { apiErrorResponse } from "@/src/shared/http/api-error";

export function curriculumJson(data: unknown, init?: ResponseInit) {
  return NextResponse.json(data, init);
}

export function curriculumErrorResponse(error: unknown, request?: NextRequest) {
  return apiErrorResponse(error, request, {
    label: "curriculum",
    isDomainError: (candidate): candidate is CurriculumError => candidate instanceof CurriculumError,
    validationCode: "CURRICULUM_VALIDATION_FAILED",
    unknownCode: "CURRICULUM_UNKNOWN",
    unknownMessage: "Unexpected curriculum service failure.",
  });
}
