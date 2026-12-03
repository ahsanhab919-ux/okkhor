import { resolveMediaObjectDriver, resolveR2Config } from "@/src/modules/media/domain/media-config";

import { getObjectStore } from "./object-store";

/** A well-known key the readiness probe reads to prove the broker can reach object storage. */
export const DELIVERY_SENTINEL_KEY = "media/health/sentinel";

export type DeliveryHealth = "ok" | "degraded";

/**
 * The delivery sub-signal (`D9`): a single cheap, bounded `head` against object storage. Only R2 —
 * the production delivery backend — is probed; a memory driver has no remote to check, so it
 * reports `ok`. A failed probe is `degraded`, which is **advisory** (never a 503 on its own): the
 * database is the hard dependency. The bounded R2 client (increment 2) keeps this probe short.
 */
export async function checkDeliveryHealth(): Promise<DeliveryHealth> {
  if (resolveMediaObjectDriver() === "memory" || !resolveR2Config()) {
    return "ok";
  }

  try {
    await getObjectStore().head(DELIVERY_SENTINEL_KEY);

    return "ok";
  } catch {
    return "degraded";
  }
}
