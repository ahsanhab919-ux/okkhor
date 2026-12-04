import { createHash } from "node:crypto";

/**
 * The single hashing convention for opaque secrets at rest — verification codes, refresh tokens, and
 * device ids. sha256 hex; the raw value is never persisted.
 */
export function hashOpaqueToken(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}
