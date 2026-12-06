import { createLogger } from "@/src/modules/platform/infrastructure/logger";
import { incrementCounter } from "@/src/modules/platform/infrastructure/metrics";
import type { LeaderLock, LeaderLockHandle } from "@/src/modules/platform/infrastructure/postgres-leader-lock";

import { setSchedulerStatus } from "./scheduler-status";

/**
 * The minimal in-process recurring-job runner — the `ADR-008` scheduling seam.
 *
 * `ADR-008`'s rollout Steps 3–6 are the readiness calendar, its reversible pre-approved actions, the
 * runbook, and tests; this runner is the smallest thing that turns a **delivered but unscheduled**
 * producer into a **scheduled** one without a cron service, a queue, or a second system to run
 * (`weekly-roundups-slice.md` §4.1, §8, §14; `operational-calendar.md` §7, §10).
 *
 * It is deliberately narrow. It owns **cadence only**:
 *
 * - it wakes on a fixed tick and runs each job whose interval has elapsed since its last attempt;
 * - it never overlaps two runs of the same job;
 * - it isolates a job failure — a throw is logged and swallowed, so one job can never stop the tick
 *   or the other jobs (`weekly-roundups-slice.md` §9.3, §11);
 * - it is **in-memory**: the last-attempt map is process-local and resets on restart, so it is a
 *   cadence aid, never a correctness guarantee. Correctness (at most one digest per member per ISO
 *   week) lives in the producer's idempotency, not here (`weekly-roundups-slice.md` §9.1).
 *
 * ## Single-process assumption
 *
 * The last-attempt map is process-local, so this runner may run on **exactly one instance**. When a
 * `leaderLock` is supplied it holds a Postgres advisory lock and runs jobs **only while it is the
 * leader**; every other replica is a follower that contends on each tick and takes over if the
 * leader's connection drops. With no `leaderLock` (memory-only local work) it runs unconditionally,
 * as before — the single-process assumption is then explicit rather than implicit.
 *
 * It owns no calendar model, no readiness view, and no action — those live in the
 * `operational-calendar` module. The runner knows only a job's name, interval, and `run` hook.
 */

/** One recurring job: a stable name, a minimum gap, and the hook the runner calls. */
export type RecurringJob = {
  /** Stable name, used in logs. */
  name: string;
  /** The minimum gap between two attempts of this job. */
  intervalMs: number;
  /**
   * The job's hook, called with the instant the attempt started. Expected to be best-effort and to
   * swallow its own per-item failures (as `deliverWeeklyRoundups` does); a throw is caught here.
   */
  run: (now: Date) => Promise<unknown>;
};

/** The running handle: a deterministic `tick` and an idempotent `stop`. */
export type RecurringJobRunner = {
  /** Run every due job once. Exposed for tests and for an operator's one-off manual run. */
  tick: () => Promise<void>;
  /** Stop the underlying timer. Idempotent. */
  stop: () => void;
};

export type StartRecurringJobsOptions = {
  jobs: RecurringJob[];
  /** How often the runner wakes to check for due jobs. Defaults to one minute. */
  tickMs?: number;
  /** Injectable clock, so a run's due-check is deterministic in tests. */
  now?: () => Date;
  /**
   * Optional leader election. When set, jobs run only while this instance holds the lock; a
   * follower contends for it on each tick. Omit for single-instance (memory) operation.
   */
  leaderLock?: LeaderLock;
};

/** The runner's wake cadence: fine enough that an unelapsed weekly interval is never the delay. */
export const DEFAULT_TICK_MS = 60_000;

const log = createLogger("scheduler");

/**
 * Starts the runner. It returns immediately and runs jobs in the background from the next tick
 * onward; every job is due on the first tick because the last-attempt map starts empty.
 */
export function startRecurringJobs({
  jobs,
  tickMs = DEFAULT_TICK_MS,
  now = () => new Date(),
  leaderLock,
}: StartRecurringJobsOptions): RecurringJobRunner {
  const lastAttemptAt = new Map<string, number>();
  const inFlight = new Set<string>();
  let stopped = false;

  // No lock ⇒ single-instance mode: this process is always allowed to run.
  let isLeader = leaderLock === undefined;
  let leadership: LeaderLockHandle | null = null;
  let contending = false;

  if (leaderLock) {
    setSchedulerStatus({ state: "standby", leader: false });
  } else {
    setSchedulerStatus({ state: "running", leader: null });
  }

  function stepDown(): void {
    isLeader = false;
    leadership = null;
    setSchedulerStatus({ state: "standby", leader: false });
    log.warn("Lost scheduler leadership; will re-contend on the next tick.");
    incrementCounter("scheduler.leadership_lost");
  }

  /** One attempt to become the leader. A no-op once leader, while contending, or when stopping. */
  async function contend(): Promise<void> {
    if (stopped || !leaderLock || isLeader || contending) {
      return;
    }

    contending = true;

    try {
      const handle = await leaderLock.tryAcquire();

      if (stopped) {
        await handle?.release();
        return;
      }

      if (handle) {
        isLeader = true;
        leadership = handle;
        handle.onLost(stepDown);
        setSchedulerStatus({ state: "running", leader: true });
        log.info("Acquired scheduler leadership.");
        incrementCounter("scheduler.leadership_acquired");
      } else {
        setSchedulerStatus({ state: "standby", leader: false });
      }
    } catch (error) {
      log.error("Scheduler leadership election failed.", {}, error);
      setSchedulerStatus({ state: "standby", leader: false });
    } finally {
      contending = false;
    }
  }

  async function attempt(job: RecurringJob, atMs: number): Promise<void> {
    if (inFlight.has(job.name)) {
      return;
    }

    inFlight.add(job.name);
    const startedAt = Date.now();

    try {
      await job.run(now());
      log.info("Ran job.", { job: job.name, durationMs: Date.now() - startedAt });
      incrementCounter("scheduler.job_runs", { job: job.name });
    } catch (error) {
      log.error("Job failed.", { job: job.name, durationMs: Date.now() - startedAt }, error);
      incrementCounter("scheduler.job_failures", { job: job.name });
    } finally {
      inFlight.delete(job.name);
      // Record the attempt on success and failure alike: a persistently failing job then waits a
      // full interval instead of hot-looping on every tick.
      lastAttemptAt.set(job.name, atMs);
    }
  }

  async function tick(): Promise<void> {
    if (stopped) {
      return;
    }

    // A follower does not run work; it spends the tick contending for leadership instead.
    if (leaderLock && !isLeader) {
      await contend();

      if (!isLeader) {
        return;
      }
    }

    const atMs = now().getTime();
    setSchedulerStatus({ lastTickAt: new Date(atMs).toISOString() });

    await Promise.all(
      jobs.map((job) => {
        const last = lastAttemptAt.get(job.name);

        if (last !== undefined && atMs - last < job.intervalMs) {
          return Promise.resolve();
        }

        return attempt(job, atMs);
      }),
    );
  }

  // Try for leadership immediately so a leader starts promptly rather than after the first tick.
  if (leaderLock) {
    void contend();
  }

  const handle = jobs.length > 0 ? setInterval(() => void tick(), tickMs) : undefined;

  // Do not let the scheduler's own timer hold the process open.
  if (handle && typeof (handle as { unref?: () => void }).unref === "function") {
    (handle as { unref: () => void }).unref();
  }

  return {
    tick,
    stop: () => {
      stopped = true;

      if (handle) {
        clearInterval(handle);
      }

      const held = leadership;
      leadership = null;

      if (held) {
        void held.release();
      }
    },
  };
}
