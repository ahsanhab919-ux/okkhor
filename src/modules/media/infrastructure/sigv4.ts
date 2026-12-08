import { createHash, createHmac } from "node:crypto";

/**
 * AWS Signature Version 4 *query-string* presigning, hand-rolled so the application needs no S3
 * SDK (`ADR-003` chooses R2's S3-compatible API; this is the narrow slice of it the platform uses).
 * The signer is pure — it reads a clock value passed in, does no I/O — which is what makes it
 * unit-testable against fixed vectors.
 *
 * The signed-header set is always `host`, plus `content-type` and/or `content-disposition` when the
 * caller supplies them; the payload hash is `UNSIGNED-PAYLOAD`, which is the standard presigned-URL
 * form: the client that later performs the request must send exactly the signed headers.
 */
export type PresignS3Input = {
  method: "GET" | "PUT" | "HEAD" | "DELETE";
  /** Origin only, e.g. `https://<account>.r2.cloudflarestorage.com`. */
  endpoint: string;
  bucket: string;
  key: string;
  /** The signing region; R2 uses `auto`. */
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  expiresInSeconds: number;
  /** Optional Content-Type to bind into SigV4 signed headers (recommended for PUT uploads). */
  contentType?: string;
  /** Optional Content-Disposition to bind into SigV4 signed headers alongside `content-type`. */
  contentDisposition?: string;
  /**
   * Operation query parameters to sign into the canonical query string (e.g. `list-type=2` and
   * `prefix` for `ListObjectsV2`). They are sorted and encoded together with the `X-Amz-*` params.
   */
  query?: Record<string, string>;
  now?: Date;
};

const ALGORITHM = "AWS4-HMAC-SHA256";
const SERVICE = "s3";
const UNSIGNED_PAYLOAD = "UNSIGNED-PAYLOAD";

function sha256Hex(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

function hmac(key: Buffer | string, value: string): Buffer {
  return createHmac("sha256", key).update(value, "utf8").digest();
}

/** RFC 3986 encoding: encode everything outside the unreserved set. */
function encodeRfc3986(value: string): string {
  return encodeURIComponent(value).replace(
    /[!'()*]/g,
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

/** Encodes a path segment-by-segment so the `/` separators survive. */
function encodePath(path: string): string {
  return path
    .split("/")
    .map((segment) => encodeRfc3986(segment))
    .join("/");
}

function formatAmzDate(date: Date): string {
  return date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

function buildSigningKey(secretAccessKey: string, dateStamp: string, region: string): Buffer {
  const dateKey = hmac(`AWS4${secretAccessKey}`, dateStamp);
  const regionKey = hmac(dateKey, region);
  const serviceKey = hmac(regionKey, SERVICE);

  return hmac(serviceKey, "aws4_request");
}

/**
 * Returns a fully-signed URL the client may use for the given method until it expires. Callers
 * pass `now` in tests to make the signature deterministic.
 */
export function presignS3Url(input: PresignS3Input): string {
  const now = input.now ?? new Date();
  const amzDate = formatAmzDate(now);
  const dateStamp = amzDate.slice(0, 8);
  const credentialScope = `${dateStamp}/${input.region}/${SERVICE}/aws4_request`;
  const host = new URL(input.endpoint).host;
  const canonicalUri = `/${encodeRfc3986(input.bucket)}/${encodePath(input.key)}`;
  const normalizedContentType = input.contentType?.trim();
  const normalizedDisposition = input.contentDisposition?.trim();

  const signedHeaderPairs: [string, string][] = [["host", host]];
  if (normalizedContentType) {
    signedHeaderPairs.push(["content-type", normalizedContentType]);
  }
  if (normalizedDisposition) {
    signedHeaderPairs.push(["content-disposition", normalizedDisposition]);
  }
  signedHeaderPairs.sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0));

  const signedHeaders = signedHeaderPairs.map(([name]) => name).join(";");
  const canonicalHeaders = signedHeaderPairs.map(([name, value]) => `${name}:${value}\n`).join("");

  const queryParams: [string, string][] = [
    ...Object.entries(input.query ?? {}),
    ["X-Amz-Algorithm", ALGORITHM],
    ["X-Amz-Credential", `${input.accessKeyId}/${credentialScope}`],
    ["X-Amz-Date", amzDate],
    ["X-Amz-Expires", String(input.expiresInSeconds)],
    ["X-Amz-SignedHeaders", signedHeaders],
  ];
  const canonicalQueryString = queryParams
    .map(([name, value]) => [encodeRfc3986(name), encodeRfc3986(value)] as const)
    .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
    .map(([name, value]) => `${name}=${value}`)
    .join("&");

  const canonicalRequest = [
    input.method,
    canonicalUri,
    canonicalQueryString,
    canonicalHeaders,
    signedHeaders,
    UNSIGNED_PAYLOAD,
  ].join("\n");

  const stringToSign = [ALGORITHM, amzDate, credentialScope, sha256Hex(canonicalRequest)].join("\n");
  const signature = hmac(buildSigningKey(input.secretAccessKey, dateStamp, input.region), stringToSign).toString(
    "hex",
  );

  return `${input.endpoint}${canonicalUri}?${canonicalQueryString}&X-Amz-Signature=${signature}`;
}
