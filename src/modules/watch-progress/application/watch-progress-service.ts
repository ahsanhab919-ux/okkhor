import { ZodError } from "zod";

import { WatchProgressError } from "@/src/modules/watch-progress/domain/watch-progress-errors";
import { recordWatchProgressSchema } from "@/src/modules/watch-progress/domain/watch-progress-schemas";
import type {
  ListResumableOptions,
  RecordWatchProgressInput,
  SummarizeWatchRangeOptions,
  WatchProgressActor,
  WatchProgressRecord,
  WatchRangeSummary,
  WatchRetentionCohort,
} from "@/src/modules/watch-progress/domain/watch-progress-types";
import { getWatchProgressRepository } from "@/src/modules/watch-progress/infrastructure/watch-progress-repository";

export const DEFAULT_RESUMABLE_LIMIT = 20;
export const MAX_RESUMABLE_LIMIT = 50;
export const DEFAULT_RETENTION_COHORTS = 3;

function parseWatchProgressSchema<T>(schema: { parse: (value: unknown) => T }, value: unknown): T {
  try {
    return schema.parse(value);
  } catch (error) {
    if (error instanceof ZodError) {
      const detail = error.issues[0]?.message || "Watch progress request failed validation.";
      throw new WatchProgressError(detail, "WATCH_PROGRESS_VALIDATION_FAILED", 400);
    }

    throw error;
  }
}

function normalizeLimit(limit?: number, fallback = DEFAULT_RESUMABLE_LIMIT) {
  if (!limit || !Number.isFinite(limit) || limit <= 0) {
    return fallback;
  }

  return Math.min(Math.floor(limit), MAX_RESUMABLE_LIMIT);
}

/** Validates a telemetry payload, converting a schema failure into a 400. */
export function parseRecordWatchProgressInput(input: unknown): RecordWatchProgressInput {
  return parseWatchProgressSchema(recordWatchProgressSchema, input);
}

/**
 * Records the acting member's progress on an episode. The write is an idempotent upsert on
 * `(userId, episodeId)`; completion, once set, is sticky so a later partial write never clears it.
 */
export async function recordWatchProgress(
  actor: WatchProgressActor,
  input: RecordWatchProgressInput,
): Promise<WatchProgressRecord> {
  const parsed = parseRecordWatchProgressInput(input);
  const now = new Date().toISOString();

  return getWatchProgressRepository().saveProgress({
    userId: actor.id,
    episodeId: parsed.episodeId,
    positionSeconds: Math.round(parsed.positionSeconds),
    completedAt: parsed.completed ? now : undefined,
    updatedAt: now,
  });
}

/** The acting member's account-backed resume state for one episode. */
export async function getWatchProgress(
  actor: WatchProgressActor,
  episodeId: string,
): Promise<WatchProgressRecord | undefined> {
  return getWatchProgressRepository().getProgress(actor.id, episodeId);
}

/** The acting member's unfinished titles, most-recently-watched first. */
export async function listResumableWatchProgress(
  actor: WatchProgressActor,
  input: { limit?: number } = {},
): Promise<WatchProgressRecord[]> {
  const options: ListResumableOptions = { limit: normalizeLimit(input.limit) };

  return getWatchProgressRepository().listResumable(actor.id, options);
}

/** Platform-wide watch rollup for one Analytics range preset. */
export async function summarizeWatchRange(
  options: SummarizeWatchRangeOptions,
): Promise<WatchRangeSummary> {
  return getWatchProgressRepository().summarizeRange(options);
}

/** Platform-wide weekly return-rate cohorts for the Analytics retention table. */
export async function listWatchRetentionCohorts(
  limit = DEFAULT_RETENTION_COHORTS,
): Promise<WatchRetentionCohort[]> {
  return getWatchProgressRepository().listRetentionCohorts({
    limit: normalizeLimit(limit, DEFAULT_RETENTION_COHORTS),
  });
}
