import { NextRequest, NextResponse } from "next/server";

import { REQUEST_ID_HEADER, resolveRequestId } from "./request-id";

/**
 * The shape every module error shares: a stable code, a human message, and the HTTP status. An
 * optional `details` carries machine-readable context (only `AuthError` sets it today).
 */
export interface DomainErrorLike {
  code: string;
  message: string;
  status: number;
  details?: unknown;
}

/** The per-module knobs the shared failure path needs to reproduce that module's envelope. */
export interface ApiErrorSpec<TDomainError extends DomainErrorLike> {
  /** Console label for the unexpected branch, e.g. `"media"`. */
  label: string;
  /** The module's own domain error class guard. */
  isDomainError: (error: unknown) => error is TDomainError;
  /** Code for a malformed JSON body; omit to keep the historical no-branch behaviour. */
  validationCode?: string;
  /** Code for an unexpected failure. */
  unknownCode: string;
  /** Message for an unexpected failure. */
  unknownMessage: string;
}

const INVALID_JSON_MESSAGE = "Request body must be valid JSON.";

/** The uniform failure envelope; `details` is omitted entirely when it carries nothing. */
function errorEnvelope(code: string, message: string, requestId: string, details: unknown) {
  return {
    error: {
      code,
      message,
      ...(details === undefined ? {} : { details }),
      requestId,
    },
  };
}

function withRequestId(response: NextResponse, requestId: string) {
  response.headers.set(REQUEST_ID_HEADER, requestId);
  return response;
}

/**
 * The single failure choke point for every module-backed endpoint. It returns the uniform envelope
 * `{ error: { code, message, details?, requestId } }`, echoes the request id on the response, and
 * keeps the historical status mapping: a module error carries its own status, a malformed JSON body
 * is a 400 (where the module declares a validation code), anything else is a logged 500. Pass the
 * request to correlate the response with the rest of the request's logs; omit it and a fresh id is
 * minted.
 */
export function apiErrorResponse<TDomainError extends DomainErrorLike>(
  error: unknown,
  request: NextRequest | undefined,
  spec: ApiErrorSpec<TDomainError>,
): NextResponse {
  const requestId = resolveRequestId(request);

  if (spec.isDomainError(error)) {
    return withRequestId(
      NextResponse.json(errorEnvelope(error.code, error.message, requestId, error.details), {
        status: error.status,
      }),
      requestId,
    );
  }

  if (spec.validationCode && error instanceof SyntaxError) {
    return withRequestId(
      NextResponse.json(
        errorEnvelope(spec.validationCode, INVALID_JSON_MESSAGE, requestId, undefined),
        { status: 400 },
      ),
      requestId,
    );
  }

  console.error(`[${spec.label}] ${spec.unknownMessage}`, error);

  return withRequestId(
    NextResponse.json(
      errorEnvelope(spec.unknownCode, spec.unknownMessage, requestId, undefined),
      { status: 500 },
    ),
    requestId,
  );
}
