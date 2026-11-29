export type CurriculumErrorCode =
  | "CURRICULUM_VALIDATION_FAILED"
  | "CURRICULUM_FORBIDDEN"
  | "CURRICULUM_NOT_FOUND";

export class CurriculumError extends Error {
  constructor(
    message: string,
    public readonly code: CurriculumErrorCode,
    public readonly status: number,
  ) {
    super(message);
    this.name = "CurriculumError";
  }
}
