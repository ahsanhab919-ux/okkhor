// src/modules/gateway/domain/edge-context.ts

/** The framework-free view of one inbound request at the edge. */
export interface EdgeContext {
  readonly method: string;
  /**
   * The request path. Mutable because the locale rewrite (`localeRewrite`, order 40) normalizes an
   * unprefixed public path to its locale-prefixed form before anything keys on it. Every filter
   * after it — the lane classifier, the cache status header, the access log — sees the normalized
   * value; the pre filters ordered before it see the requested value.
   */
  pathname: string;
  readonly search: string;
  readonly host: string;
  /** The request origin (scheme + host), e.g. `https://okkhor.io`; used to build absolute redirects. */
  readonly origin: string;
  readonly headers: ReadonlyMap<string, string>;
  readonly clientIp: string;
  /** Headers to set on the downstream (origin) request. */
  readonly forwardedRequestHeaders: Record<string, string>;
  /** Headers to set on whatever response the edge returns. */
  readonly responseHeaders: Record<string, string>;
  /** Carry bag (nonce, start time, filtersRun, filterErrors). */
  readonly meta: Record<string, unknown>;
  requestId: string;
}

/** The response an edge filter may produce. The adapter serializes/redirects it. */
export interface EdgeResponse {
  status: number;
  body?: unknown;
  headers?: Record<string, string>;
  redirectTo?: string;
}

export type EdgeOutcome =
  | { kind: "continue" }
  | { kind: "respond"; response: EdgeResponse };
