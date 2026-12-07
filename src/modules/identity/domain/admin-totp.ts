import { createCipheriv, createDecipheriv, hkdfSync, randomBytes, randomInt } from "node:crypto";

import { getAuthSecret } from "@/src/modules/identity/domain/auth-config";

/**
 * Admin TOTP secret protection and recovery-code minting (WP-C, decisions C5/C6/C12). The secret is
 * encrypted with AES-256-GCM under a key derived by HKDF-SHA256 from the mandatory `AUTH_JWT_SECRET`
 * (so a DB dump yields no live authenticator secret); recovery codes are minted as two five-character
 * base32 groups and are only ever stored as `hashOpaqueToken` hashes by the caller.
 */
const HKDF_SALT = Buffer.from("okkhor-admin-totp-hkdf-salt", "utf8");
const HKDF_INFO = Buffer.from("okkhor-admin-totp-v1", "utf8");
const KEY_BYTES = 32;
const IV_BYTES = 12;

const RECOVERY_CODE_CHARS = 10;
const RECOVERY_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

function deriveKey(): Buffer {
  return Buffer.from(hkdfSync("sha256", getAuthSecret(), HKDF_SALT, HKDF_INFO, KEY_BYTES));
}

/** Encrypts a base32 secret as `iv:tag:ciphertext`, every part hex-encoded (decision C5). */
export function encryptTotpSecret(secret: string): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", deriveKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(secret, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();

  return `${iv.toString("hex")}:${tag.toString("hex")}:${ciphertext.toString("hex")}`;
}

/** Reverses {@link encryptTotpSecret}; a malformed payload or a tampered tag/ciphertext throws. */
export function decryptTotpSecret(payload: string): string {
  const [ivHex, tagHex, ciphertextHex] = payload.split(":");

  if (!ivHex || !tagHex || !ciphertextHex) {
    throw new Error("The TOTP secret payload is malformed.");
  }

  const decipher = createDecipheriv("aes-256-gcm", deriveKey(), Buffer.from(ivHex, "hex"));
  decipher.setAuthTag(Buffer.from(tagHex, "hex"));

  return Buffer.concat([
    decipher.update(Buffer.from(ciphertextHex, "hex")),
    decipher.final(),
  ]).toString("utf8");
}

function randomRecoveryChars(): string {
  let out = "";

  for (let index = 0; index < RECOVERY_CODE_CHARS; index += 1) {
    out += RECOVERY_ALPHABET[randomInt(0, RECOVERY_ALPHABET.length)];
  }

  return out;
}

/** Formats ten base32 characters as `XXXXX-XXXXX` (decision C12). */
export function formatRecoveryCode(chars: string): string {
  return `${chars.slice(0, 5)}-${chars.slice(5)}`;
}

/** Mints `count` unique recovery codes in the display format (decision C6). */
export function generateRecoveryCodes(count: number): string[] {
  const codes = new Set<string>();

  while (codes.size < count) {
    codes.add(formatRecoveryCode(randomRecoveryChars()));
  }

  return [...codes];
}

/** Canonicalizes a recovery code for hashing/comparison: uppercase, non-alphanumerics stripped. */
export function normalizeRecoveryCode(code: string): string {
  return code.toUpperCase().replace(/[^A-Z0-9]/g, "");
}
