export type OperationalCalendarErrorCode =
  | "CALENDAR_VALIDATION_FAILED"
  | "CALENDAR_FORBIDDEN"
  | "CALENDAR_NOT_FOUND";

export class OperationalCalendarError extends Error {
  constructor(
    message: string,
    public readonly code: OperationalCalendarErrorCode,
    public readonly status: number,
  ) {
    super(message);
    this.name = "OperationalCalendarError";
  }
}
