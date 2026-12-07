import type { NextRequest } from "next/server";

/**
 * The per-request correlation id. The edge middleware mints it once and puts it on the forwarded
 * request headers, so every handler and every error envelope in a request report the same id. It
 * rides back on the response too, so a caller can quote it when reporting a failure.
 */
export const REQUEST_ID_HEADER = "x-request-id";

/**
 * Resolves the correlation id for the current request. The edge middleware mints it and forwards it
 * on the request headers; a handler invoked without the middleware (tests, direct calls) mints a
 * fresh id so the envelope is never empty.
 */
export function resolveRequestId(request?: NextRequest): string {
  const fromHeader = request?.headers.get(REQUEST_ID_HEADER)?.trim();
  return fromHeader || crypto.randomUUID();
}
