export class AuthError extends Error {
  constructor(
    message: string,
    public readonly code:
      | "AUTH_VALIDATION_FAILED"
      | "AUTH_USER_EXISTS"
      | "AUTH_INVALID_CREDENTIALS"
      | "AUTH_UNAUTHORIZED"
      | "AUTH_FORBIDDEN"
      | "AUTH_ACCOUNT_DISABLED"
      | "AUTH_TOKEN_INVALID"
      | "AUTH_TOKEN_EXPIRED"
      | "AUTH_RESET_INVALID"
      | "AUTH_VERIFICATION_INVALID"
      | "AUTH_EMAIL_UNVERIFIED"
      | "AUTH_RATE_LIMITED"
      | "AUTH_PASSWORD_MISMATCH"
      | "AUTH_SESSION_NOT_FOUND"
      | "AUTH_USER_NOT_FOUND"
      | "AUTH_DEVICE_NOT_FOUND"
      | "AUTH_DEVICE_LIMIT_REACHED"
      | "AUTH_PASSWORD_BREACHED"
      | "PROFILE_PIN_INVALID",
    public readonly status: number,
    /**
     * Optional machine-readable context for the failure, surfaced verbatim as `error.details` in the
     * response envelope. A validation failure carries `{ issues: [{ path, message }] }`.
     */
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = "AuthError";
  }
}
