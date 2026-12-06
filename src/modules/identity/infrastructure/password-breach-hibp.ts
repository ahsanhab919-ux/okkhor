import { createHash } from "node:crypto";

import { normalizePasswordForComparison } from "@/src/modules/identity/domain/common-passwords";
import { DEPENDENCY_POLICIES } from "@/src/modules/platform/resilience/application/policies";
import { withResilience } from "@/src/modules/platform/resilience/application/resilience";
import { DependencyRejected } from "@/src/modules/platform/resilience/domain/dependency-policy";

export const HIBP_RANGE_BASE = "https://api.pwnedpasswords.com/range/";
export const HIBP_USER_AGENT = "okkhor-auth-service";

/**
 * True when the password's SHA-1 suffix appears with a non-zero count in the HIBP Pwned Passwords
 * range response. Only the 5-character SHA-1 prefix leaves the process (k-anonymity). Runs as a
 * resilience command: `withResilience` owns the timeout, circuit breaker, and bulkhead. It throws on
 * a degraded outcome (a non-2xx, a transport failure, or a timeout) so the caller can fail open.
 */
export async function checkHibpRange(password: string): Promise<boolean> {
  const normalized = normalizePasswordForComparison(password);
  const sha1 = createHash("sha1").update(normalized).digest("hex").toUpperCase();
  const prefix = sha1.slice(0, 5);
  const suffix = sha1.slice(5);

  const outcome = await withResilience(DEPENDENCY_POLICIES.hibp, async (signal) => {
    const response = await fetch(HIBP_RANGE_BASE + prefix, {
      headers: { "Add-Padding": "true", "User-Agent": HIBP_USER_AGENT },
      signal,
    });

    if (!response.ok) {
      throw new DependencyRejected("HIBP range request failed with status " + response.status + ".");
    }

    return response.text();
  });

  if (!outcome.ok) {
    throw new Error(outcome.detail ?? "HIBP range request failed (" + outcome.reason + ").");
  }

  const body = outcome.value;

  for (const line of body.split(/\r?\n/)) {
    const [candidateSuffix, count] = line.split(":");

    if (candidateSuffix?.trim().toUpperCase() === suffix && Number(count) > 0) {
      return true;
    }
  }

  return false;
}
