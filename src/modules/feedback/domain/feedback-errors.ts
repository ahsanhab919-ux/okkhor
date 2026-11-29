export type FeedbackErrorCode = "FEEDBACK_VALIDATION_FAILED";

export class FeedbackError extends Error {
  constructor(
    message: string,
    public readonly code: FeedbackErrorCode,
    public readonly status: number,
  ) {
    super(message);
    this.name = "FeedbackError";
  }
}
