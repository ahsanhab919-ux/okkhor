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

export type CheckoutResult = { url: string; providerReference: string };

export type RawWebhookInput = {
  rawBody: string;
  headers: Record<string, string>;
};

export type NormalizedEvent = {
  providerReference: string;
  status: "confirmed" | "failed" | "cancelled";
  amountMinor: number;
  currency: string;
};

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

export interface PaymentProvider {
  readonly name: string;
  createCheckout(request: CheckoutRequest): Promise<CheckoutResult>;
  parseWebhook(input: RawWebhookInput): Promise<NormalizedEvent>;
}
