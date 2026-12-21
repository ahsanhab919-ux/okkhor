import type { NextRequest } from "next/server";

import { curriculumErrorResponse, curriculumJson } from "@/src/modules/curriculum/api/curriculum-http";
import {
  createCurriculumUnit,
  setCurriculumUnitStatus,
} from "@/src/modules/curriculum/application/curriculum-service";
import { hasScope } from "@/src/modules/identity/domain/staff-authorization";
import { getSharedPostgresPool } from "@/src/modules/platform/infrastructure/postgres-config";
import { CurriculumError } from "@/src/modules/curriculum/domain/curriculum-errors";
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

/** Deletes a curriculum unit by `?id=...`. Administrator (`curriculum-editor`) only. */
export async function DELETE(request: NextRequest) {
  try {
    const actor = await resolveCurriculumActor(request);
    if (!hasScope(actor.claims, "curriculum-editor")) {
      throw new CurriculumError("Only a curriculum editor can delete units.", "CURRICULUM_FORBIDDEN", 403);
    }
    const id = request.nextUrl.searchParams.get("id")?.trim() ?? "";
    if (!id) {
      throw new CurriculumError("id query parameter is required.", "CURRICULUM_VALIDATION_FAILED", 400);
    }
    const pool = getSharedPostgresPool();
    const res = await pool.query(`DELETE FROM curriculum_units WHERE id = $1`, [id]);
    if (res.rowCount === 0) {
      throw new CurriculumError("Curriculum unit not found.", "CURRICULUM_NOT_FOUND", 404);
    }
    return curriculumJson({ ok: true, id });
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error, request);
    }
    return curriculumErrorResponse(error, request);
  }
}
