import type { NextRequest } from "next/server";

import { analyticsErrorResponse, analyticsJson } from "@/src/modules/analytics/api/analytics-http";
import { recordEvent } from "@/src/modules/analytics/application/analytics-service";

import { resolveOptionalAnalyticsActor } from "../analytics-actor";

export const runtime = "nodejs";

/**
 * Records a measurement event. Public by design: player events must land even when the viewer is
 * signed out. The acting member is resolved from the cookie — never from the body — so attribution
 * cannot be spoofed.
 */
export async function POST(request: NextRequest) {
  try {
    const actor = await resolveOptionalAnalyticsActor(request);
    const body = await request.json();
    const event = await recordEvent(body, actor?.id ?? null);

    return analyticsJson({ event: { id: event.id } }, { status: 202 });
  } catch (error) {
    return analyticsErrorResponse(error, request);
  }
}
