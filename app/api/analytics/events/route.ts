import type { NextRequest } from "next/server";

import {
  analyticsErrorResponse,
  analyticsJson,
} from "@/src/modules/analytics/api/analytics-http";
import {
  assertClientSubmittableEvent,
  recordEvent,
} from "@/src/modules/analytics/application/analytics-service";
import { providerToLane, type QoeLane } from "@/src/modules/analytics/domain/qoe-types";
import { resolveEpisodeVideoProvider } from "@/src/modules/episodes/application/episode-provider";
import { getClientIdentifier } from "@/src/modules/identity/api/auth-http";
import { enforceApiRateLimit } from "@/src/modules/platform/application/api-rate-limit";

import { resolveAnalyticsActor } from "../analytics-actor";

export const runtime = "nodejs";

/** The body guard: only a `qoe_summary` needs the episode lookup that stamps `expectedLane`. */
function qoeSummaryEpisodeId(body: unknown): string | null {
  if (typeof body !== "object" || body === null) {
    return null;
  }

  const candidate = body as { name?: unknown; episodeId?: unknown };

  if (candidate.name !== "qoe_summary" || typeof candidate.episodeId !== "string") {
    return null;
  }

  return candidate.episodeId;
}

/**
 * Records a measurement event. Open to signed-out viewers by design — a free sample's telemetry must
 * land — but hardened against forgery (`M12`):
 *
 * 1. a **present-but-invalid** access token is a 401, not a silent anonymous fallback;
 * 2. the submission is throttled per member (or per client IP when anonymous);
 * 3. a **server-owned** event (`checkout_start`, `checkout_success`, `first_paid_playback`,
 *    `returning_watcher`) is rejected with a 403, so a forged conversion signal cannot inflate the
 *    admin funnel — those are written only by the server-side emitters that call `recordEvent`.
 *
 * The acting member is resolved from the cookie — never from the body — so attribution cannot be
 * spoofed. A `qoe_summary` additionally gets its `expectedLane` stamped from the episode's provider,
 * resolved server-side (§6.2).
 */
export async function POST(request: NextRequest) {
  try {
    const actor = await resolveAnalyticsActor(request);
    await enforceApiRateLimit("analytics", actor?.id ?? getClientIdentifier(request));

    const body = await request.json();
    assertClientSubmittableEvent(body);

    const episodeId = qoeSummaryEpisodeId(body);
    const expectedLane: QoeLane | null = episodeId
      ? providerToLane(await resolveEpisodeVideoProvider(episodeId))
      : null;

    const event = await recordEvent(body, actor?.id ?? null, { expectedLane });

    return analyticsJson({ event: { id: event.id } }, { status: 202 });
  } catch (error) {
    return analyticsErrorResponse(error, request);
  }
}
