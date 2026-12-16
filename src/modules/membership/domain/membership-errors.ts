export type MembershipErrorCode =
  | "MEMBERSHIP_PLAN_NOT_FOUND"
  | "MEMBERSHIP_PROVIDER_INVALID"
  | "MEMBERSHIP_AMOUNT_MISMATCH"
  | "MEMBERSHIP_CURRENCY_MISMATCH"
  | "MEMBERSHIP_ALREADY_CONFIRMED"
  | "MEMBERSHIP_ALREADY_REFUNDED"
  | "MEMBERSHIP_REFUND_DECLINED"
  | "MEMBERSHIP_REFUND_IN_PROGRESS"
  | "MEMBERSHIP_NOT_FOUND"
  | "MEMBERSHIP_NOT_ACTIVE"
  | "MEMBERSHIP_VALIDATION_FAILED"
  | "MEMBERSHIP_FORBIDDEN";

export class MembershipError extends Error {
  constructor(
    message: string,
    public readonly code: MembershipErrorCode,
    public readonly status: number,
  ) {
    super(message);
    this.name = "MembershipError";
  }
}
