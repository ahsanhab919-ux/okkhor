import { randomUUID } from "node:crypto";

import { ZodError } from "zod";

import { canCurate } from "@/src/modules/curriculum/domain/curriculum-authorization";
import { DEFAULT_CURRICULUM_STATUS } from "@/src/modules/curriculum/domain/curriculum-config";
import { CurriculumError } from "@/src/modules/curriculum/domain/curriculum-errors";
import {
  createCurriculumUnitSchema,
  updateCurriculumUnitSchema,
  type CreateCurriculumUnitPayload,
  type UpdateCurriculumUnitPayload,
} from "@/src/modules/curriculum/domain/curriculum-schemas";
import type {
  CreateCurriculumUnitInput,
  CurriculumActor,
  CurriculumLevel,
  CurriculumStatusCount,
  CurriculumUnit,
  UpdateCurriculumUnitInput,
} from "@/src/modules/curriculum/domain/curriculum-types";
import { getCurriculumRepository } from "@/src/modules/curriculum/infrastructure/curriculum-repository";

/**
 * The canonical class-level order, so a learner's path reads Class 6 → HSC rather than whatever order
 * the rows were written (`learning-path-slice.md` §5).
 */
const LEVEL_ORDER: Record<CurriculumLevel, number> = {
  "class-6": 0,
  "class-7": 1,
  "class-8": 2,
  "class-9": 3,
  "class-10": 4,
  ssc: 5,
  hsc: 6,
};

function parseCurriculumSchema<T>(schema: { parse: (value: unknown) => T }, value: unknown): T {
  try {
    return schema.parse(value);
  } catch (error) {
    if (error instanceof ZodError) {
      const detail = error.issues[0]?.message || "Curriculum request failed validation.";
      throw new CurriculumError(detail, "CURRICULUM_VALIDATION_FAILED", 400);
    }

    throw error;
  }
}

/**
 * Curation is administrator-only. The endpoints and pages still gate on the role, but the service
 * re-checks it so no use case can be reached without it (`curriculum-slice.md` §7).
 */
function requireCurator(actor: CurriculumActor): void {
  if (!canCurate(actor.claims)) {
    throw new CurriculumError("Only a curriculum editor can curate the curriculum.", "CURRICULUM_FORBIDDEN", 403);
  }
}

/** Validates a create payload, converting a schema failure into a 400 `CURRICULUM_VALIDATION_FAILED`. */
export function parseCreateCurriculumUnitInput(input: unknown): CreateCurriculumUnitPayload {
  return parseCurriculumSchema(createCurriculumUnitSchema, input);
}

/** Validates a status-change payload, converting a schema failure into a 400 `CURRICULUM_VALIDATION_FAILED`. */
export function parseUpdateCurriculumUnitInput(input: unknown): UpdateCurriculumUnitPayload {
  return parseCurriculumSchema(updateCurriculumUnitSchema, input);
}

/** Lists the curated syllabus. Administrator-only. */
export async function listCurriculumUnits(actor: CurriculumActor): Promise<CurriculumUnit[]> {
  requireCurator(actor);

  return getCurriculumRepository().listUnits();
}

/**
 * How many units sit in each status — an exact `COUNT(*) … GROUP BY status`. The console tallies its
 * published/draft figures from this rather than counting the (bounded) list in memory (audit D7).
 * Administrator-only.
 */
export async function countCurriculumUnitsByStatus(actor: CurriculumActor): Promise<CurriculumStatusCount[]> {
  requireCurator(actor);

  return getCurriculumRepository().countUnitsByStatus();
}

/**
 * The published syllabus for learners, ordered by class level then title. Unlike `listCurriculumUnits`
 * this read is **ungated**: a published unit is public content, so it needs no actor, and only
 * `published` rows are returned — a draft is never exposed (`learning-path-slice.md` §5, §7).
 */
export async function listPublishedCurriculumUnits(): Promise<CurriculumUnit[]> {
  const units = await getCurriculumRepository().listUnits();

  return units
    .filter((unit) => unit.status === "published")
    .sort(
      (left, right) =>
        LEVEL_ORDER[left.level] - LEVEL_ORDER[right.level] || left.title.localeCompare(right.title),
    );
}

/**
 * Curates a new syllabus unit. It is stamped with its curator, a fresh id, the draft status, and the
 * create/update time, then persisted (`curriculum-slice.md` §6).
 */
export async function createCurriculumUnit(
  actor: CurriculumActor,
  input: CreateCurriculumUnitInput,
): Promise<CurriculumUnit> {
  requireCurator(actor);

  const parsed = parseCreateCurriculumUnitInput(input);
  const timestamp = new Date().toISOString();
  const unit: CurriculumUnit = {
    id: randomUUID(),
    title: parsed.title,
    level: parsed.level,
    subject: parsed.subject,
    summary: parsed.summary,
    status: DEFAULT_CURRICULUM_STATUS,
    createdBy: actor.id,
    createdAt: timestamp,
    updatedAt: timestamp,
  };

  return getCurriculumRepository().createUnit(unit);
}

/**
 * Advances a unit's status (draft ↔ published). Administrator-only; an unknown unit id is a 404
 * rather than a silent no-op (`curriculum-slice.md` §6).
 */
export async function setCurriculumUnitStatus(
  actor: CurriculumActor,
  input: UpdateCurriculumUnitInput,
): Promise<CurriculumUnit> {
  requireCurator(actor);

  const parsed = parseUpdateCurriculumUnitInput(input);
  const updated = await getCurriculumRepository().updateUnitStatus(parsed.id, parsed.status, new Date().toISOString());

  if (!updated) {
    throw new CurriculumError("That curriculum unit does not exist.", "CURRICULUM_NOT_FOUND", 404);
  }

  return updated;
}
