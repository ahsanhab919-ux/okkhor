import type { NextRequest } from "next/server";

import { analyticsErrorResponse, analyticsJson } from "@/src/modules/analytics/api/analytics-http";
import { recordEvent } from "@/src/modules/analytics/application/analytics-service";
import { providerToLane, type QoeLane } from "@/src/modules/analytics/domain/qoe-types";
import { resolveEpisodeVideoProvider } from "@/src/modules/episodes/application/episode-provider";

import { resolveOptionalAnalyticsActor } from "../analytics-actor";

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
 * Records a measurement event. Public by design: player events must land even when the viewer is
 * signed out. The acting member is resolved from the cookie — never from the body — so attribution
 * cannot be spoofed. A `qoe_summary` additionally gets its `expectedLane` stamped from the episode's
 * provider, resolved server-side (§6.2).
 */
export async function POST(request: NextRequest) {
  try {
    const actor = await resolveOptionalAnalyticsActor(request);
    const body = await request.json();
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
