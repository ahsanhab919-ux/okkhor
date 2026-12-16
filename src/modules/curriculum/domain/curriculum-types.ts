import type { AccessClaims, UserRole } from "@/src/modules/identity/domain/auth-types";

/**
 * The class levels the Stitch "Curriculum Control" screen groups units by, as a closed set
 * (`curriculum-slice.md` §5). A unit declares exactly one level and one subject, so the syllabus can
 * be sliced the way the screen's cards are.
 */
export const CURRICULUM_LEVELS = [
  "class-6",
  "class-7",
  "class-8",
  "class-9",
  "class-10",
  "ssc",
  "hsc",
] as const;

export type CurriculumLevel = (typeof CURRICULUM_LEVELS)[number];

/**
 * A curriculum unit's lifecycle. An administrator drafts a unit, then publishes it — the state the
 * Stitch activity feed calls "approved" (`curriculum-slice.md` §5, §13).
 */
export const CURRICULUM_STATUSES = ["draft", "published"] as const;

export type CurriculumStatus = (typeof CURRICULUM_STATUSES)[number];

/**
 * A curated syllabus unit: one class level, one subject, and a title, owned by the archive team. Its
 * identity is a surrogate `id`; `createdBy` records which administrator curated it
 * (`curriculum-slice.md` §5).
 */
export type CurriculumUnit = {
  id: string;
  title: string;
  level: CurriculumLevel;
  subject: string;
  /** An optional short description; absent when the curator left it blank. */
  summary?: string;
  status: CurriculumStatus;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
};

/**
 * The acting user, passed into curriculum use cases as plain data. `claims` is the authorization
 * source for every predicate in this module; `roles` is retained until Task 17 retires it.
 */
export type CurriculumActor = {
  id: string;
  roles: UserRole[];
  claims: AccessClaims;
};

/** The create-unit payload as received; `summary` is optional. */
export type CreateCurriculumUnitInput = {
  title: string;
  level: CurriculumLevel;
  subject: string;
  summary?: string;
};

/** The status-change payload as received, naming the unit to advance. */
export type UpdateCurriculumUnitInput = {
  id: string;
  status: CurriculumStatus;
};

/** A curriculum status with how many units hold it (audit D7). */
export type CurriculumStatusCount = {
  status: CurriculumStatus;
  count: number;
};

export type CurriculumRepository = {
  /** Persists a unit. Returns the stored record. */
  createUnit(unit: CurriculumUnit): Promise<CurriculumUnit>;
  /** Lists every unit, newest first. */
  listUnits(): Promise<CurriculumUnit[]>;
  /**
   * How many units hold each status — a `COUNT(*) … GROUP BY status`. The console tallies its
   * published/draft figures from this rather than counting the (bounded) list in memory (audit D7).
   */
  countUnitsByStatus(): Promise<CurriculumStatusCount[]>;
  /** Advances a unit's status. Returns the stored record, or `undefined` when no such unit exists. */
  updateUnitStatus(id: string, status: CurriculumStatus, updatedAt: string): Promise<CurriculumUnit | undefined>;
};

export type CurriculumStore = {
  units: CurriculumUnit[];
};
