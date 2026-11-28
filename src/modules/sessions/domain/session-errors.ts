export type SessionErrorCode = "SESSION_VALIDATION_FAILED" | "SESSION_FORBIDDEN" | "SESSION_NOT_FOUND";

export class SessionError extends Error {
  constructor(
    message: string,
    public readonly code: SessionErrorCode,
    public readonly status: number,
  ) {
    super(message);
    this.name = "SessionError";
  }
}
