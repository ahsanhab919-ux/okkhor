import { createHash } from "node:crypto";

import { normalizePasswordForComparison } from "@/src/modules/identity/domain/common-passwords";

export const HIBP_RANGE_BASE = "https://api.pwnedpasswords.com/range/";
export const HIBP_TIMEOUT_MS = 2500;
export const HIBP_USER_AGENT = "okkhor-auth-service";

/**
 * True when the password's SHA-1 suffix appears with a non-zero count in the HIBP Pwned Passwords
 * range response. Only the 5-character SHA-1 prefix leaves the process (k-anonymity). Throws on a
 * transport failure, an abort, or a non-2xx response, so the caller can decide to fail open.
 */
export async function checkHibpRange(password: string): Promise<boolean> {
  const normalized = normalizePasswordForComparison(password);
  const sha1 = createHash("sha1").update(normalized).digest("hex").toUpperCase();
  const prefix = sha1.slice(0, 5);
  const suffix = sha1.slice(5);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), HIBP_TIMEOUT_MS);

  try {
    const response = await fetch(HIBP_RANGE_BASE + prefix, {
      headers: { "Add-Padding": "true", "User-Agent": HIBP_USER_AGENT },
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new Error("HIBP range request failed with status " + response.status + ".");
    }

    const body = await response.text();

    for (const line of body.split(/\r?\n/)) {
      const [candidateSuffix, count] = line.split(":");

      if (candidateSuffix?.trim().toUpperCase() === suffix && Number(count) > 0) {
        return true;
      }
    }

    return false;
  } finally {
    clearTimeout(timer);
  }
}
