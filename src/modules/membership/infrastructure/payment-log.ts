export type PaymentLogEvent =
  | "checkout_start"
  | "checkout_created"
  | "gateway_call"
  | "gateway_retry"
  | "token_granted"
  | "token_refreshed"
  | "activation"
  | "reconcile"
  | "refund_requested"
  | "refund_settled";

/**
 * One `[payments]`-prefixed line per gateway interaction / decision (`D6`). Callers MUST NOT pass
 * app secrets, the bearer token, or an unmasked phone number — pass a masked tail only.
 */
export function logPaymentEvent(event: PaymentLogEvent, fields: Record<string, unknown>): void {
  const line = `[payments] ${JSON.stringify({ event, ...fields })}`;
  if (fields.level === "error") {
    console.error(line);
  } else {
    console.info(line);
  }
}
