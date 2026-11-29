export type CommunicationsErrorCode =
  | "COMMUNICATIONS_VALIDATION_FAILED"
  | "COMMUNICATIONS_FORBIDDEN"
  | "COMMUNICATIONS_NOT_FOUND";

export class CommunicationsError extends Error {
  constructor(
    message: string,
    public readonly code: CommunicationsErrorCode,
    public readonly status: number,
  ) {
    super(message);
    this.name = "CommunicationsError";
  }
}
