import { spawn } from "node:child_process";
import { mkdir, mkdtemp, readFile, readdir, rm } from "node:fs/promises";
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

/** One artifact the executor produced on disk, ready for the runner to upload. */
export type TranscodeOutput = {
  /** The destination object key. */
  key: string;
  /** The absolute path of the produced file inside the workspace. */
  file: string;
  contentType: string;
};

/**
 * The seam that turns a claimed job into files on disk. The runner hands the executor a fresh,
 * writable `workspace` and deletes it after uploading, so a produced ladder is streamed to storage
 * one artifact at a time rather than buffered in the Node heap.
 */
export type TranscodeExecutor = (job: TranscodeJob, workspace: string) => Promise<TranscodeOutput[]>;

export type TranscodeRunnerDeps = {
  execute: TranscodeExecutor;
  /** How many jobs to drain this tick. Defaults to `TRANSCODE_BATCH_SIZE`. */
  batchSize?: number;
};

/** The base directory transcode work runs in; `TRANSCODE_WORK_DIR` overrides the OS temp dir. */
function resolveWorkDirRoot(): string {
  const configured = process.env.TRANSCODE_WORK_DIR?.trim();

  return configured && configured.length > 0 ? configured : tmpdir();
}

/**
 * Drains the transcode queue once: claim → execute → upload → mark. The executor writes its ladder
 * to a private workspace on disk; the runner uploads each artifact (one file read at a time) and
 * removes the workspace, so uploads happen only once the ladder is complete and never all at once.
 * Returns the number of jobs that succeeded this tick.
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

    const workRoot = resolveWorkDirRoot();
    await mkdir(workRoot, { recursive: true });
    const workspace = await mkdtemp(join(workRoot, "okkhor-transcode-"));

    try {
      const outputs = await deps.execute(job, workspace);

      // Uploaded one artifact at a time, straight off disk: at most one segment is in the heap.
      for (const output of outputs) {
        await store.putObject(output.key, await readFile(output.file), output.contentType);
      }

      await repository.markSucceeded(job.id, timestamp);
      completed += 1;
    } catch (error) {
      await repository.markFailed(job.id, error instanceof Error ? error.message : String(error), timestamp);
    } finally {
      await rm(workspace, { recursive: true, force: true });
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
 * The production executor: stream the mezzanine from object storage straight to disk, run one
 * ffmpeg ladder pass, and describe every produced playlist and segment by its path in the
 * workspace. The runner uploads them, so neither the mezzanine nor the whole ladder ever lives in
 * the Node heap (`§4.3`).
 */
export async function ffmpegTranscodeExecutor(job: TranscodeJob, workspace: string): Promise<TranscodeOutput[]> {
  const store = getObjectStore();
  const inputPath = join(workspace, `source${extname(job.sourceKey) || ".mp4"}`);
  const downloaded = await store.downloadToFile(job.sourceKey, inputPath);

  if (!downloaded) {
    throw new Error(`Transcode source ${job.sourceKey} is missing from storage.`);
  }

  const outputDir = join(workspace, "hls");
  await mkdir(outputDir, { recursive: true });
  await spawnFfmpeg(buildHlsTranscodeArgs({ inputPath, outputDir }));

  const files = await walkFiles(outputDir);

  return files.map((file) => ({
    key: `${job.outputPrefix}/${file}`,
    file: join(outputDir, file),
    contentType: CONTENT_TYPES_BY_EXTENSION[extname(file).toLowerCase()] ?? "application/octet-stream",
  }));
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
