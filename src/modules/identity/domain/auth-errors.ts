export class AuthError extends Error {
  constructor(
    message: string,
    public readonly code:
      | "AUTH_VALIDATION_FAILED"
      | "AUTH_USER_EXISTS"
      | "AUTH_INVALID_CREDENTIALS"
      | "AUTH_UNAUTHORIZED"
      | "AUTH_FORBIDDEN"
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
      | "AUTH_PASSWORD_BREACHED",
    public readonly status: number,
  ) {
    super(message);
    this.name = "AuthError";
  }
}
