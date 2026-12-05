import { NextResponse } from "next/server";

import { CurriculumError } from "@/src/modules/curriculum/domain/curriculum-errors";

export function curriculumJson(data: unknown, init?: ResponseInit) {
  return NextResponse.json(data, init);
}

export function curriculumErrorResponse(error: unknown) {
  if (error instanceof CurriculumError) {
    return curriculumJson(
      {
        error: {
          code: error.code,
          message: error.message,
        },
      },
      { status: error.status },
    );
  }

  if (error instanceof SyntaxError) {
    return curriculumJson(
      {
        error: {
          code: "CURRICULUM_VALIDATION_FAILED",
          message: "Request body must be valid JSON.",
        },
      },
      { status: 400 },
    );
  }

  return curriculumJson(
    {
      error: {
        code: "CURRICULUM_UNKNOWN",
        message: "Unexpected curriculum service failure.",
      },
    },
    { status: 500 },
  );
}
