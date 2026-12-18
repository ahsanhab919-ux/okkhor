import { brotliDecompressSync, gunzipSync, inflateSync } from "node:zlib";

const CSP_NONCE_RE = /'nonce-([A-Za-z0-9+/_-]+={0,2})'/;

/** Extracts the CSP nonce from a response's CSP or CSP-Report-Only header, if present. */
export function extractCspNonce(headers) {
  const csp = headers["content-security-policy"] ?? headers["content-security-policy-report-only"];
  if (typeof csp !== "string") return null;
  const match = csp.match(CSP_NONCE_RE);
  return match ? match[1] : null;
}

/**
 * Stamps `nonce` onto every `<script>` tag and overwrites any stale `nonce="..."` attribute (for
 * example from an earlier ISR cache render or build-time `<link rel="preload" nonce="...">`).
 * Mirrors `workers/page-edge/src/nonce.ts`.
 */
export function stampHtmlNonces(html, nonce) {
  const refreshed = html.replace(
    /(<[a-zA-Z][^>]*?\s)nonce=(?:"[^"]*"|'[^']*')/g,
    `$1nonce="${nonce}"`,
  );

  return refreshed.replace(/<script\b(?![^>]*\bnonce=)([^>]*)>/gi, `<script nonce="${nonce}"$1>`);
}

/** Decodes a possibly compressed HTTP response buffer (`gzip`, `br`, `deflate`) into UTF-8 text. */
export function decodeHtmlBody(buffer, contentEncoding) {
  const encoding = typeof contentEncoding === "string" ? contentEncoding.trim().toLowerCase() : "";

  if (!encoding || encoding === "identity") {
    return buffer.toString("utf8");
  }
  if (encoding === "gzip" || encoding === "x-gzip") {
    return gunzipSync(buffer).toString("utf8");
  }
  if (encoding === "br") {
    return brotliDecompressSync(buffer).toString("utf8");
  }
  if (encoding === "deflate") {
    return inflateSync(buffer).toString("utf8");
  }

  return null;
}
