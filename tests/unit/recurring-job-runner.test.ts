import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { startRecurringJobs, type RecurringJob } from "@/app/scheduler/recurring-job-runner";

/** Sunday 2026-11-29, the last day of ISO week `2026-W48`. */
const NOW = new Date("2026-11-29T12:00:00.000Z");
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const TICK_MS = 1_000;

describe("startRecurringJobs", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, "info").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("runs a job on the first tick, skips it until its interval elapses, then runs it again", async () => {
    let clock = NOW.getTime();
    const run = vi.fn(async () => "ok");
    const runner = startRecurringJobs({
      jobs: [{ name: "weekly", intervalMs: WEEK_MS, run }],
      tickMs: TICK_MS,
      now: () => new Date(clock),
    });

    await vi.advanceTimersByTimeAsync(TICK_MS);
    expect(run).toHaveBeenCalledTimes(1);
    expect(run).toHaveBeenCalledWith(new Date(clock));

    // The clock has not moved a full interval, so the next tick is a no-op.
    await vi.advanceTimersByTimeAsync(TICK_MS);
    expect(run).toHaveBeenCalledTimes(1);

    // A full interval later the job is due again.
    clock += WEEK_MS;
    await vi.advanceTimersByTimeAsync(TICK_MS);
    expect(run).toHaveBeenCalledTimes(2);

    runner.stop();
  });

  it("isolates a failing job: it is logged, swallowed, and not retried until its interval elapses", async () => {
    let clock = NOW.getTime();
    const run = vi.fn(async () => {
      throw new Error("boom");
    });
    const runner = startRecurringJobs({
      jobs: [{ name: "bad", intervalMs: WEEK_MS, run }],
      tickMs: TICK_MS,
      now: () => new Date(clock),
    });

    await vi.advanceTimersByTimeAsync(TICK_MS);
    expect(run).toHaveBeenCalledTimes(1);
    // The throw is caught and logged, never left to reject a tick.
    expect(console.error).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(TICK_MS);
    expect(run).toHaveBeenCalledTimes(1);

    runner.stop();
  });

  it("keeps the other jobs running when one job fails", async () => {
    const good = vi.fn(async () => "ok");
    const bad = vi.fn(async () => {
      throw new Error("boom");
    });
    const runner = startRecurringJobs({
      jobs: [
        { name: "bad", intervalMs: WEEK_MS, run: bad },
        { name: "good", intervalMs: WEEK_MS, run: good },
      ],
      tickMs: TICK_MS,
      now: () => NOW,
    });

    await vi.advanceTimersByTimeAsync(TICK_MS);

    expect(bad).toHaveBeenCalledTimes(1);
    expect(good).toHaveBeenCalledTimes(1);

    runner.stop();
  });

  it("never overlaps two runs of the same job", async () => {
    let release: (() => void) | undefined;
    const inFlight = new Promise<void>((resolve) => {
      release = resolve;
    });
    const run = vi.fn(() => inFlight);
    const runner = startRecurringJobs({
      // `intervalMs: 0` makes the interval guard inert, so only the in-flight guard is exercised.
      jobs: [{ name: "slow", intervalMs: 0, run }],
      tickMs: TICK_MS,
      now: () => NOW,
    });

    await vi.advanceTimersByTimeAsync(TICK_MS);
    expect(run).toHaveBeenCalledTimes(1);

    // A second tick arrives while the first run is still pending: it is skipped, not stacked.
    await vi.advanceTimersByTimeAsync(TICK_MS);
    expect(run).toHaveBeenCalledTimes(1);

    release?.();
    await vi.advanceTimersByTimeAsync(0);

    runner.stop();
  });

  it("stops the timer so no further tick runs a job", async () => {
    const run = vi.fn(async () => "ok");
    const runner = startRecurringJobs({
      jobs: [{ name: "weekly", intervalMs: 0, run }],
      tickMs: TICK_MS,
      now: () => NOW,
    });

    runner.stop();

    await vi.advanceTimersByTimeAsync(TICK_MS * 5);
    expect(run).not.toHaveBeenCalled();
  });

  it("exposes a manual tick for a one-off run", async () => {
    const run = vi.fn(async () => "ok");
    const runner = startRecurringJobs({
      jobs: [{ name: "weekly", intervalMs: WEEK_MS, run }],
      now: () => NOW,
    });

    await runner.tick();

    expect(run).toHaveBeenCalledTimes(1);

    runner.stop();
  });

  it("starts no timer when there are no jobs", () => {
    const setIntervalSpy = vi.spyOn(globalThis, "setInterval");
    const runner: ReturnType<typeof startRecurringJobs> = startRecurringJobs({ jobs: [] });

    expect(setIntervalSpy).not.toHaveBeenCalled();

    runner.stop();
  });
});
