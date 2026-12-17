export type NotificationErrorCode =
  | "NOTIFICATION_NOT_FOUND"
  | "NOTIFICATION_SUPPRESSION_NOT_FOUND"
  | "NOTIFICATION_VALIDATION_FAILED"
  | "NOTIFICATION_SIGNATURE_INVALID";

export class NotificationError extends Error {
  constructor(
    message: string,
    public readonly code: NotificationErrorCode,
    public readonly status: number,
  ) {
    super(message);
    this.name = "NotificationError";
  }
}
