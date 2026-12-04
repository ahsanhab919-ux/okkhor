import { createHash, timingSafeEqual } from "node:crypto";

/**
 * The single hashing convention for opaque secrets at rest — verification codes, refresh tokens, and
 * device ids. sha256 hex; the raw value is never persisted.
 */
export function hashOpaqueToken(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

/**
 * Compares two hex-encoded digests without leaking, through timing, the position of the first
 * differing byte (SP4 §6.5, L4). Uses `crypto.timingSafeEqual` over equal-length buffers; a length
 * mismatch, an empty input, or non-hex input returns `false` without ever calling the primitive.
 */
export function constantTimeEqualsHex(a: string, b: string): boolean {
  if (a.length === 0 || a.length !== b.length) {
    return false;
  }

  const left = Buffer.from(a, "hex");
  const right = Buffer.from(b, "hex");

  if (left.length === 0 || left.length !== right.length) {
    return false;
  }

  return timingSafeEqual(left, right);
}
