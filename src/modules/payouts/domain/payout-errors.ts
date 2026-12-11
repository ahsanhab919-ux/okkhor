export type PayoutErrorCode =
  | "PAYOUT_VALIDATION_FAILED"
  | "PAYOUT_FORBIDDEN"
  | "PAYOUT_NOT_FOUND";

export class PayoutError extends Error {
  constructor(
    message: string,
    public readonly code: PayoutErrorCode,
    public readonly status: number,
  ) {
    super(message);
    this.name = "PayoutError";
  }
}
