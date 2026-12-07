/**
 * The scheduler's observable state — a process-local snapshot the readiness probe reports.
 *
 * The runner is in-process, so its liveness is invisible to a container orchestrator: a replica
 * whose timer died, or one that is a follower waiting for the advisory lock, looks exactly like a
 * healthy leader from the outside. This registry is the missing signal. The runner writes its state
 * here on every transition; `GET /api/health/ready` reads it. It is **advisory** — a follower is a
 * normal, healthy state, not an un-readiness — but it makes "is the scheduler actually running on
 * this instance, and is it the leader?" answerable.
 *
 * State is held on `globalThis` so the runner and the route share one instance across module
 * reloads.
 */

export type SchedulerState =
  | "disabled" // OPERATIONAL_SCHEDULER_ENABLED=false, or a non-Node runtime (edge/build)
  | "not_started" // register() has not run yet (tests, or the probe hit before boot)
  | "running" // this instance is running jobs (leader, or no lock configured)
  | "standby"; // configured with a leader lock but another replica holds it

export type SchedulerStatus = {
  state: SchedulerState;
  /** `true` iff this instance holds the leader lock; `null` when no lock is configured. */
  leader: boolean | null;
  /** ISO instant of the last tick, or `null` before the first one. */
  lastTickAt: string | null;
};

declare global {
  var __okkhorSchedulerStatus: SchedulerStatus | undefined;
}

const DEFAULT: SchedulerStatus = { state: "not_started", leader: null, lastTickAt: null };

export function getSchedulerStatus(): SchedulerStatus {
  return globalThis.__okkhorSchedulerStatus ?? DEFAULT;
}

export function setSchedulerStatus(next: Partial<SchedulerStatus>): void {
  globalThis.__okkhorSchedulerStatus = { ...getSchedulerStatus(), ...next };
}

/** Test-only: return the registry to its pre-boot state. */
export function resetSchedulerStatusForTesting(): void {
  globalThis.__okkhorSchedulerStatus = undefined;
}
