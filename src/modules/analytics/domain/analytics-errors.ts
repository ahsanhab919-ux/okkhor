export type AnalyticsErrorCode = "ANALYTICS_VALIDATION_FAILED";

export class AnalyticsError extends Error {
  constructor(
    message: string,
    public readonly code: AnalyticsErrorCode,
    public readonly status: number,
  ) {
    super(message);
    this.name = "AnalyticsError";
  }
}
