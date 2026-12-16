export type AuditErrorCode = "AUDIT_VALIDATION_FAILED" | "AUDIT_FORBIDDEN";

/**
 * The content-audit module's error type, mirroring the other modules' `*Error` classes so the shared
 * `apiErrorResponse` choke point can map it to the uniform `{ error: { code, message } }` envelope.
 */
export class AuditError extends Error {
  constructor(
    message: string,
    public readonly code: AuditErrorCode,
    public readonly status: number,
  ) {
    super(message);
    this.name = "AuditError";
  }
}
