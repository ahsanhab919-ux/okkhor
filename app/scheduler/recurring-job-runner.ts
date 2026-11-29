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
};

/** The runner's wake cadence: fine enough that an unelapsed weekly interval is never the delay. */
export const DEFAULT_TICK_MS = 60_000;

/**
 * Starts the runner. It returns immediately and runs jobs in the background from the next tick
 * onward; every job is due on the first tick because the last-attempt map starts empty.
 */
export function startRecurringJobs({
  jobs,
  tickMs = DEFAULT_TICK_MS,
  now = () => new Date(),
}: StartRecurringJobsOptions): RecurringJobRunner {
  const lastAttemptAt = new Map<string, number>();
  const inFlight = new Set<string>();
  let stopped = false;

  async function attempt(job: RecurringJob, atMs: number): Promise<void> {
    if (inFlight.has(job.name)) {
      return;
    }

    inFlight.add(job.name);

    try {
      await job.run(now());
      console.info(`[scheduler] Ran job "${job.name}".`);
    } catch (error) {
      console.error(`[scheduler] Job "${job.name}" failed.`, error);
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

    const atMs = now().getTime();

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
    },
  };
}
