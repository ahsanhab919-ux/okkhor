export type CheckoutRequest = {
  paymentId: string;
  providerReference: string;
  amountMinor: number;
  currency: string;
  planLabel: string;
  successUrl: string;
  failUrl: string;
  cancelUrl: string;
  ipnUrl: string;
  customer: { name: string; email?: string; phone: string };
};

export type CheckoutResult = {
  url: string;
  providerReference: string;
  /**
   * The gateway's own id for the checkout: bKash's `paymentID`, Stripe's session id, SSLCommerz's
   * `tran_id`. Persisted so `/payment/query` and `/payment/refund` can address the payment later.
   */
  gatewayPaymentId: string;
};

export type RawWebhookInput = {
  rawBody: string;
  headers: Record<string, string>;
};

export type NormalizedEvent = {
  providerReference: string;
  status: "pending" | "confirmed" | "failed" | "cancelled";
  amountMinor: number;
  currency: string;
  /** The gateway's own transaction id (bKash `trxID`), recorded at confirmation when available. */
  gatewayTrxId?: string;
};

export type RefundRequest = {
  gatewayPaymentId: string;
  /** The original transaction id — bKash's `/payment/refund` addresses the payment by `trxID`. */
  gatewayTrxId: string;
  providerReference: string;
  amountMinor: number;
  currency: string;
  reason: string;
};

export type RefundResult = {
  providerReference: string;
  /** The gateway's refund transaction id (bKash's refund `trxID`). */
  refundReference: string;
  amountMinor: number;
  status: "refunded";
};

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

export interface PaymentProvider {
  readonly name: string;
  createCheckout(request: CheckoutRequest): Promise<CheckoutResult>;
  parseWebhook(input: RawWebhookInput): Promise<NormalizedEvent>;
  /** Optional: reads a payment's current state at the gateway (reconciliation). */
  queryPayment?(gatewayPaymentId: string): Promise<NormalizedEvent>;
  /** Optional: refunds a confirmed payment at the gateway. */
  refund?(request: RefundRequest): Promise<RefundResult>;
}
