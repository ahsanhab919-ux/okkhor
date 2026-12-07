/**
 * The self-hosted transcode queue's domain (`§4.3`): one row per video asset awaiting an HLS
 * ladder. A job is `queued` when an upload completes, `running` while exactly one worker holds it,
 * then `succeeded` or `failed`. The repository — not the runner — owns the status machine.
 */
export type TranscodeJobStatus = "queued" | "running" | "succeeded" | "failed";

/** Every job status — the single source for validation and iteration. */
export const TRANSCODE_JOB_STATUSES: readonly TranscodeJobStatus[] = [
  "queued",
  "running",
  "succeeded",
  "failed",
];

/** How many times a job may fail before it is terminal. */
export const TRANSCODE_MAX_ATTEMPTS = 3;

/**
 * How long a `running` job's claim is honoured. A worker that crashes mid-transcode leaves a
 * `running` job that would otherwise never be reclaimed; after this window the claim is considered
 * abandoned and the job is retried (`reclaimExpired`). Generous on purpose — a legitimate ladder
 * must never be re-run while its worker is still alive.
 */
export const TRANSCODE_CLAIM_LEASE_MS = 60 * 60 * 1000;

/** A unit of transcode work: one uploaded video asset → one HLS ladder. */
export type TranscodeJob = {
  id: string;
  /** The media asset whose bytes are the mezzanine source. At most one live job per asset. */
  assetId: string;
  /** The object key of the uploaded source video. */
  sourceKey: string;
  /** The key prefix the ladder writes into; the master lands at `${outputPrefix}/master.m3u8`. */
  outputPrefix: string;
  status: TranscodeJobStatus;
  /** Failed attempts so far; only `markFailed` increments it. */
  attempts: number;
  createdAt: string;
  updatedAt: string;
  startedAt?: string;
  completedAt?: string;
  error?: string;
};

/**
 * The transcode-queue port (`ADR-003`, `ADR-008`). Claim atomicity lives in the driver: the memory
 * driver is single-threaded, the postgres driver uses `FOR UPDATE SKIP LOCKED`.
 */
export type TranscodeJobsRepository = {
  /** Adds a queued job unless a live (`queued`/`running`) job already exists for the asset. */
  enqueueJob(job: TranscodeJob): Promise<void>;
  /**
   * Atomically claims the least-attempted, oldest `queued` job, flipping it to `running` and
   * stamping `startedAt`. Returns `undefined` when the queue is empty. Two workers never claim the
   * same job, so the runner is safe to run on every node.
   */
  claimNextQueued(now: string): Promise<TranscodeJob | undefined>;
  /** Marks a running job `succeeded` and records `completedAt`. */
  markSucceeded(jobId: string, now: string): Promise<void>;
  /**
   * Records a failed attempt: increments `attempts` and, while under `TRANSCODE_MAX_ATTEMPTS`,
   * returns the job to `queued`; at the ceiling it becomes `failed` and terminal.
   */
  markFailed(jobId: string, error: string, now: string): Promise<void>;
  /**
   * Reclaims `running` jobs whose `startedAt` predates `staleBefore` — a claim stranded by a worker
   * that crashed mid-transcode. Each reclaimed job is retried exactly like a failed attempt
   * (`attempts` incremented; `queued` while under the ceiling, `failed` at it). Returns how many
   * jobs were reclaimed. The `startedAt` field is the lease, so this is safe to run on every node.
   */
  reclaimExpired(now: string, staleBefore: string): Promise<number>;
  getJobById(jobId: string): Promise<TranscodeJob | undefined>;
  /** The live (`queued`/`running`) job for an asset, if any — the enqueue idempotency read. */
  findLiveJobByAssetId(assetId: string): Promise<TranscodeJob | undefined>;
};
