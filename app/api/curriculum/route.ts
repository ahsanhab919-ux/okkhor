import type { NextRequest } from "next/server";

import { curriculumErrorResponse, curriculumJson } from "@/src/modules/curriculum/api/curriculum-http";
import {
  createCurriculumUnit,
  setCurriculumUnitStatus,
} from "@/src/modules/curriculum/application/curriculum-service";
import { authErrorResponse } from "@/src/modules/identity/api/auth-http";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";

import { resolveCurriculumActor } from "./curriculum-actor";

export const runtime = "nodejs";

/**
 * Records a new syllabus unit. Administrator-only; the unit is stamped with the caller's id as its
 * curator and starts as a draft (`curriculum-slice.md` §6).
 */
export async function POST(request: NextRequest) {
  try {
    const actor = await resolveCurriculumActor(request);
    const body = await request.json();
    const unit = await createCurriculumUnit(actor, body);

    return curriculumJson({ unit }, { status: 201 });
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error, request);
    }

    return curriculumErrorResponse(error, request);
  }
}

/**
 * Advances a unit's status (draft ↔ published). Administrator-only
 * (`curriculum-slice.md` §6).
 */
export async function PATCH(request: NextRequest) {
  try {
    const actor = await resolveCurriculumActor(request);
    const body = await request.json();
    const unit = await setCurriculumUnitStatus(actor, body);

    return curriculumJson({ unit });
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error, request);
    }

    return curriculumErrorResponse(error, request);
  }
}
