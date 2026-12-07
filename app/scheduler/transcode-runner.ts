import { spawn } from "node:child_process";
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { extname, join, relative } from "node:path";

import { buildHlsTranscodeArgs } from "@/src/modules/media/application/ffmpeg-ladder";
import { TRANSCODE_CLAIM_LEASE_MS, type TranscodeJob } from "@/src/modules/media/domain/transcode-types";
import { getObjectStore } from "@/src/modules/media/infrastructure/object-store";
import { getTranscodeJobsRepository } from "@/src/modules/media/infrastructure/transcode-jobs-repository";

import type { RecurringJob } from "./recurring-job-runner";

/**
 * The self-hosted transcode runner — the `ADR-008` consumer of the transcode queue (`§4.3`).
 *
 * It owns **cadence only**, like the roundup producer: claim the next job, run it, record the
 * outcome. Claim atomicity lives in the repository (`FOR UPDATE SKIP LOCKED`), so this file is safe
 * to run on **every node**; two nodes never transcode the same asset. Every failure is contained to
 * its own job, so one bad source never stops the queue.
 */

/** How many jobs one tick drains — small, so a tick stays short and the next tick picks up the rest. */
export const TRANSCODE_BATCH_SIZE = 2;

/** 30s: often enough to keep the queue moving, rarely enough to stay idle when it is empty. */
export const TRANSCODE_TICK_MS = 30_000;

/** One produced object the runner writes back to storage. */
export type TranscodeOutput = {
  key: string;
  bytes: Uint8Array;
  contentType: string;
};

/** The seam that turns a claimed job into outputs. The production one shells out to ffmpeg. */
export type TranscodeExecutor = (job: TranscodeJob) => Promise<TranscodeOutput[]>;

export type TranscodeRunnerDeps = {
  execute: TranscodeExecutor;
  /** How many jobs to drain this tick. Defaults to `TRANSCODE_BATCH_SIZE`. */
  batchSize?: number;
};

/**
 * Drains the transcode queue once: claim → execute → upload → mark. Uploading happens only after
 * the executor returns, so a half-written ladder is never published. Returns the number of jobs
 * that succeeded this tick.
 */
export async function runTranscodeQueue(now: Date, deps: TranscodeRunnerDeps): Promise<number> {
  const repository = getTranscodeJobsRepository();
  const store = getObjectStore();
  const timestamp = now.toISOString();
  const attempted = new Set<string>();
  let completed = 0;

  // First reclaim any claim whose worker never came back (a crash mid-transcode strands a
  // `running` job). Doing this before claiming means a reclaimed job is picked up in the same tick.
  await repository.reclaimExpired(
    timestamp,
    new Date(now.getTime() - TRANSCODE_CLAIM_LEASE_MS).toISOString(),
  );

  for (let index = 0; index < (deps.batchSize ?? TRANSCODE_BATCH_SIZE); index += 1) {
    const job = await repository.claimNextQueued(timestamp);

    // A requeued (retried) job sorts to the back but, when it is the only one left, would be
    // reclaimed within this tick; `attempted` stops that without losing later jobs.
    if (!job || attempted.has(job.id)) {
      break;
    }

    attempted.add(job.id);

    try {
      const outputs = await deps.execute(job);

      for (const output of outputs) {
        await store.putObject(output.key, output.bytes, output.contentType);
      }

      await repository.markSucceeded(job.id, timestamp);
      completed += 1;
    } catch (error) {
      await repository.markFailed(job.id, error instanceof Error ? error.message : String(error), timestamp);
    }
  }

  return completed;
}

/** Content types for the ladder's outputs; anything else is an opaque binary. */
const CONTENT_TYPES_BY_EXTENSION: Record<string, string> = {
  ".m3u8": "application/vnd.apple.mpegurl",
  ".ts": "video/mp2t",
  ".m4s": "video/iso.segment",
};

function spawnFfmpeg(args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn("ffmpeg", args, { stdio: "ignore" });

    child.on("error", reject);
    child.on("close", (code) =>
      code === 0 ? resolve() : reject(new Error(`ffmpeg exited with code ${code}.`)),
    );
  });
}

/** Recursively lists every file beneath `dir`, as paths relative to `dir`. */
async function walkFiles(dir: string, base = dir): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  const nested = await Promise.all(
    entries.map((entry) => {
      const path = join(dir, entry.name);

      return entry.isDirectory() ? walkFiles(path, base) : Promise.resolve([relative(base, path)]);
    }),
  );

  return nested.flat();
}

/**
 * The production executor: pull the mezzanine from object storage, run one ffmpeg ladder pass, and
 * return every playlist and segment as an output. The mezzanine is read through an application-side
 * `getObject`, so source bytes never need a public URL (`ADR-003`).
 */
export async function ffmpegTranscodeExecutor(job: TranscodeJob): Promise<TranscodeOutput[]> {
  const store = getObjectStore();
  const source = await store.getObject(job.sourceKey);

  if (!source) {
    throw new Error(`Transcode source ${job.sourceKey} is missing from storage.`);
  }

  const workDir = await mkdtemp(join(tmpdir(), "okkhor-transcode-"));

  try {
    const inputPath = join(workDir, `source${extname(job.sourceKey) || ".mp4"}`);
    await writeFile(inputPath, source.bytes);

    const outputDir = join(workDir, "hls");
    await mkdir(outputDir, { recursive: true });
    await spawnFfmpeg(buildHlsTranscodeArgs({ inputPath, outputDir }));

    const files = await walkFiles(outputDir);

    return Promise.all(
      files.map(async (file) => ({
        key: `${job.outputPrefix}/${file}`,
        bytes: await readFile(join(outputDir, file)),
        contentType:
          CONTENT_TYPES_BY_EXTENSION[extname(file).toLowerCase()] ?? "application/octet-stream",
      })),
    );
  } finally {
    await rm(workDir, { recursive: true, force: true });
  }
}

/** The scheduled wiring: the queue drain, at its own cadence, with the ffmpeg executor. */
export function createTranscodeRecurringJob(
  execute: TranscodeExecutor = ffmpegTranscodeExecutor,
): RecurringJob {
  return {
    name: "media-transcode",
    intervalMs: TRANSCODE_TICK_MS,
    run: (now) => runTranscodeQueue(now, { execute }),
  };
}
