import { randomUUID } from "node:crypto";
import { ZodError } from "zod";

import { AnalyticsError } from "@/src/modules/analytics/domain/analytics-errors";
import { recordEventSchema } from "@/src/modules/analytics/domain/analytics-schemas";
import type {
  AnalyticsEvent,
  AnalyticsEventCount,
  AnalyticsWindow,
  RecordEventInput,
} from "@/src/modules/analytics/domain/analytics-types";
import { getAnalyticsRepository } from "@/src/modules/analytics/infrastructure/analytics-repository";

function parseAnalyticsSchema<T>(schema: { parse: (value: unknown) => T }, value: unknown): T {
  try {
    return schema.parse(value);
  } catch (error) {
    if (error instanceof ZodError) {
      const detail = error.issues[0]?.message || "Analytics request failed validation.";
      throw new AnalyticsError(detail, "ANALYTICS_VALIDATION_FAILED", 400);
    }

    throw error;
  }
}

export function parseRecordEventInput(input: unknown) {
  return parseAnalyticsSchema(recordEventSchema, input);
}

/**
 * Records a measurement event. The client payload never carries `userId`; the caller passes the
 * resolved member id (or `null`) separately so event attribution cannot be spoofed.
 */
export async function recordEvent(
  input: RecordEventInput,
  actorId: string | null = null,
): Promise<AnalyticsEvent> {
  const parsed = parseRecordEventInput(input);
  const event: AnalyticsEvent = {
    id: randomUUID(),
    name: parsed.name,
    userId: actorId,
    episodeId: parsed.episodeId ?? null,
    sessionId: parsed.sessionId,
    properties: parsed.properties ?? {},
    occurredAt: parsed.occurredAt ?? new Date().toISOString(),
  };

  return getAnalyticsRepository().recordEvent(event);
}

/** Per-name tallies for the window — the dashboard's event rollup. */
export async function countEventsByName(window: AnalyticsWindow): Promise<AnalyticsEventCount[]> {
  return getAnalyticsRepository().countEventsByName(window);
}

/** The number of distinct viewing sessions inside the window. */
export async function countDistinctSessions(window: AnalyticsWindow): Promise<number> {
  return getAnalyticsRepository().countDistinctSessions(window);
}
