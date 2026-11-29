import { z } from "zod";

import { CURRICULUM_LEVELS, CURRICULUM_STATUSES } from "@/src/modules/curriculum/domain/curriculum-types";

/**
 * An optional unit summary. An empty string is treated as "no summary", so the form can submit a
 * blank field; it is bounded only when present (mirroring the feedback email rule).
 */
const optionalSummarySchema = z
  .string()
  .trim()
  .max(1000, "The summary must be 1000 characters or fewer.")
  .transform((value) => (value.length === 0 ? undefined : value));

/**
 * The create-unit payload. `title` and `subject` are required and non-empty; `level` is a closed set;
 * `summary` is optional context the curator may supply (`curriculum-slice.md` §6).
 */
export const createCurriculumUnitSchema = z.object({
  title: z.string().trim().min(1, "A title is required.").max(160, "The title is too long."),
  level: z.enum(CURRICULUM_LEVELS, { message: "A class level must be one of the supported levels." }),
  subject: z.string().trim().min(1, "A subject is required.").max(80, "The subject is too long."),
  summary: optionalSummarySchema.optional(),
});

export type CreateCurriculumUnitPayload = z.infer<typeof createCurriculumUnitSchema>;

/**
 * The status-change payload: the unit to advance and the status to set
 * (`curriculum-slice.md` §6).
 */
export const updateCurriculumUnitSchema = z.object({
  id: z.string().trim().min(1, "A curriculum unit id is required."),
  status: z.enum(CURRICULUM_STATUSES, { message: "A status must be draft or published." }),
});

export type UpdateCurriculumUnitPayload = z.infer<typeof updateCurriculumUnitSchema>;
