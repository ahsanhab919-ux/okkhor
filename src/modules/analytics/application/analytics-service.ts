import { randomUUID } from "node:crypto";
import { ZodError } from "zod";

import { AnalyticsError } from "@/src/modules/analytics/domain/analytics-errors";
import { recordEventSchema } from "@/src/modules/analytics/domain/analytics-schemas";
import type { RecordEventPayload } from "@/src/modules/analytics/domain/analytics-schemas";
import type {
  AnalyticsEvent,
  AnalyticsEventCount,
  AnalyticsWindow,
  RecordEventInput,
} from "@/src/modules/analytics/domain/analytics-types";
import { qoeSummaryPropertiesSchema } from "@/src/modules/analytics/domain/qoe-schemas";
import type { QoeLane, QoeSessionRecord } from "@/src/modules/analytics/domain/qoe-types";
import { getAnalyticsRepository } from "@/src/modules/analytics/infrastructure/analytics-repository";
import { getQoeSink } from "@/src/modules/analytics/infrastructure/qoe-k2-sink";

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

/** Options the route passes for a `qoe_summary`: the lane the episode's provider implies (§6.2). */
export type RecordEventOptions = {
  expectedLane?: QoeLane | null;
};

/**
 * Builds the durable QoE record from a validated payload, stamping the server-authoritative lane
 * (§6.2). The payload was already validated by `recordEventSchema`; this re-parses it only to narrow
 * `properties` to its typed shape.
 */
export function buildQoeSessionRecord(
  parsed: RecordEventPayload,
  actorId: string | null,
  expectedLane: QoeLane | null,
): QoeSessionRecord {
  const properties = qoeSummaryPropertiesSchema.parse(parsed.properties ?? {});

  return {
    id: parsed.sessionId,
    sessionId: parsed.sessionId,
    userId: actorId,
    episodeId: parsed.episodeId ?? null,
    lane: properties.lane,
    expectedLane,
    laneMismatch: expectedLane !== null && properties.lane !== expectedLane,
    startupMs: properties.startupMs,
    playedSeconds: properties.playedSeconds,
    deliveredBytes: properties.deliveredBytes,
    rebufferCount: properties.rebufferCount,
    rebufferSeconds: properties.rebufferSeconds,
    renditionHeight: properties.renditionHeight,
    renditionSwitches: properties.renditionSwitches,
    failures: properties.failures,
    completed: properties.completed,
    occurredAt: parsed.occurredAt ?? new Date().toISOString(),
  };
}

/**
 * Records a measurement event. The client payload never carries `userId`; the caller passes the
 * resolved member id (or `null`) separately so event attribution cannot be spoofed.
 *
 * A `qoe_summary` takes a different path (D9): it is produced to K2 rather than written to the event
 * log. An unconfigured sink leaves the path dark — the beacon is accepted, nothing is produced. A
 * non-QoE event is recorded exactly as before.
 */
export async function recordEvent(
  input: RecordEventInput,
  actorId: string | null = null,
  options: RecordEventOptions = {},
): Promise<AnalyticsEvent> {
  const parsed = parseRecordEventInput(input);

  if (parsed.name === "qoe_summary") {
    const record = buildQoeSessionRecord(parsed, actorId, options.expectedLane ?? null);

    await getQoeSink()?.produce(record);

    return {
      id: record.id,
      name: "qoe_summary",
      userId: actorId,
      episodeId: record.episodeId,
      sessionId: record.sessionId,
      properties: parsed.properties ?? {},
      occurredAt: record.occurredAt,
    };
  }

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
