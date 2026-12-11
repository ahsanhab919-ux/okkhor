export type MediaLogEvent =
  | "hls_denied"
  | "hls_missing"
  | "hls_upstream_error"
  | "hls_playlist_partial"
  | "hls_served"
  | "r2_retry"
  | "r2_timeout"
  | "stream_denied"
  | "stream_missing"
  | "stream_upstream_error"
  | "stream_served";

/**
 * One `[media]`-prefixed line per delivery decision (`D3`), mirroring `payment-log.ts`. Callers
 * MUST NOT pass app secrets or a signed URL — pass identifiers and counts only. `level: "error"`
 * routes to `console.error`; everything else to `console.info`.
 */
export function logMediaEvent(event: MediaLogEvent, fields: Record<string, unknown>): void {
  const line = `[media] ${JSON.stringify({ event, ...fields })}`;

  if (fields.level === "error") {
    console.error(line);
  } else {
    console.info(line);
  }
}
