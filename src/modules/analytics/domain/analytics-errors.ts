export type AnalyticsErrorCode =
  | "ANALYTICS_VALIDATION_FAILED"
  | "ANALYTICS_UNAUTHORIZED"
  | "ANALYTICS_EVENT_FORBIDDEN";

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
