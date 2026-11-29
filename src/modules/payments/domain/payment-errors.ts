export type PaymentErrorCode =
  | "PAYMENT_VALIDATION_FAILED"
  | "PAYMENT_FORBIDDEN"
  | "PAYMENT_NOT_FOUND";

export class PaymentError extends Error {
  constructor(
    message: string,
    public readonly code: PaymentErrorCode,
    public readonly status: number,
  ) {
    super(message);
    this.name = "PaymentError";
  }
}
