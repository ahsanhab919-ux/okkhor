import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * RFC 6238 TOTP primitives (WP-C, decision C3/C9/C11). Built entirely on `node:crypto` — no
 * dependency — because a check-time one-time password needs only HMAC-SHA1 and base32. Parameters:
 * HMAC-SHA1, 6 digits, a 30-second step, and a ±1 step skew at verification.
 */
export const TOTP_SECRET_BYTES = 20;
export const TOTP_STEP_SECONDS = 30;
export const TOTP_DIGITS = 6;
export const TOTP_DEFAULT_WINDOW = 1;

const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

/** Encodes a byte buffer as RFC 4648 base32, uppercase and unpadded (the authenticator convention). */
export function encodeBase32(buffer: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = "";

  for (const byte of buffer) {
    value = (value << 8) | byte;
    bits += 8;

    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }

  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }

  return output;
}

/** Decodes base32, tolerating lowercase, spaces, hyphens, and `=` padding. Throws on a bad character. */
export function decodeBase32(secret: string): Buffer {
  const cleaned = secret
    .toUpperCase()
    .replace(/[\s-]/g, "")
    .replace(/=+$/, "");

  let bits = 0;
  let value = 0;
  const bytes: number[] = [];

  for (const char of cleaned) {
    const index = BASE32_ALPHABET.indexOf(char);

    if (index === -1) {
      throw new Error(`Invalid base32 character: ${char}`);
    }

    value = (value << 5) | index;
    bits += 5;

    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }

  return Buffer.from(bytes);
}

/** A fresh 160-bit authenticator secret, base32-encoded (the RFC 4226 recommendation for SHA-1). */
export function generateTotpSecret(): string {
  return encodeBase32(randomBytes(TOTP_SECRET_BYTES));
}

function stepAt(at: number | Date | undefined, stepSeconds: number): number {
  const atSeconds =
    at === undefined
      ? Math.floor(Date.now() / 1000)
      : at instanceof Date
        ? Math.floor(at.getTime() / 1000)
        : Math.floor(at);

  return Math.floor(atSeconds / stepSeconds);
}

function codeForStep(secret: string, step: number, digits: number): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));

  const digest = createHmac("sha1", decodeBase32(secret)).update(counter).digest();
  const offset = digest[digest.length - 1] & 0x0f;
  const binary =
    ((digest[offset] & 0x7f) << 24) |
    ((digest[offset + 1] & 0xff) << 16) |
    ((digest[offset + 2] & 0xff) << 8) |
    (digest[offset + 3] & 0xff);

  return (binary % 10 ** digits).toString().padStart(digits, "0");
}

/** The current TOTP code for a secret (RFC 6238 dynamic truncation, SHA-1, zero-padded). */
export function generateTotpCode(
  secret: string,
  options: { at?: number | Date; stepSeconds?: number; digits?: number } = {},
): string {
  const stepSeconds = options.stepSeconds ?? TOTP_STEP_SECONDS;
  const digits = options.digits ?? TOTP_DIGITS;

  return codeForStep(secret, stepAt(options.at, stepSeconds), digits);
}

/**
 * Verifies a code within ±`window` steps (default ±1, decision C11). Returns the matched `step` so a
 * caller can reject a replay within the same window; a wrong shape returns `{ valid: false }`.
 */
export function verifyTotpCode(
  secret: string,
  code: string,
  options: { at?: number | Date; window?: number; stepSeconds?: number; digits?: number } = {},
): { valid: boolean; step?: number } {
  const stepSeconds = options.stepSeconds ?? TOTP_STEP_SECONDS;
  const digits = options.digits ?? TOTP_DIGITS;
  const window = options.window ?? TOTP_DEFAULT_WINDOW;
  const candidate = code.trim();

  if (candidate.length !== digits || !/^\d+$/.test(candidate)) {
    return { valid: false };
  }

  const center = stepAt(options.at, stepSeconds);

  for (let drift = -window; drift <= window; drift += 1) {
    const step = center + drift;

    if (step < 0) {
      continue;
    }

    const expected = codeForStep(secret, step, digits);

    if (timingSafeEqual(Buffer.from(candidate), Buffer.from(expected))) {
      return { valid: true, step };
    }
  }

  return { valid: false };
}

/**
 * Builds the `otpauth://` URI an authenticator app scans or a member types by hand (decision C9 —
 * manual entry, no QR). The label uses the `issuer:account` form the Key URI spec mandates.
 */
export function buildOtpAuthUri(params: { secret: string; accountName: string; issuer: string }): string {
  const label = encodeURIComponent(`${params.issuer}:${params.accountName}`);
  const query = new URLSearchParams({
    secret: params.secret,
    issuer: params.issuer,
    algorithm: "SHA1",
    digits: String(TOTP_DIGITS),
    period: String(TOTP_STEP_SECONDS),
  });

  return `otpauth://totp/${label}?${query.toString()}`;
}
