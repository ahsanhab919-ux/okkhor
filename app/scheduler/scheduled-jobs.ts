import { deliverWeeklyRoundups } from "@/app/api/notifications/roundup-producers";

import type { RecurringJob } from "./recurring-job-runner";
import { createTranscodeRecurringJob } from "./transcode-runner";

/**
 * The composition-root schedule the recurring-job runner executes — the wiring that closes
 * `weekly-roundups-slice.md` §14 ("the W2 `ADR-008` scheduler calls the producer's hook").
 *
 * It lists the jobs only; cadence, isolation, and the timer belong to
 * `startRecurringJobs` (`recurring-job-runner.ts`), and the work itself belongs to each producer.
 * The ordering is producer → hook → schedule → runner: this file knows the hook's signature and
 * nothing about how a digest is composed (`weekly-roundups-slice.md` §4.1, §8).
 */

/** One ISO week — the weekly-roundups cadence (`weekly-roundups-slice.md` §4.1, §9.1). */
export const ONE_WEEK_MS = 7 * 24 * 60 * 60 * 1000;

export const scheduledJobs: RecurringJob[] = [
  {
    name: "weekly-roundups",
    intervalMs: ONE_WEEK_MS,
    run: (now) => deliverWeeklyRoundups(now),
  },
  // The self-hosted HLS ladder (`§4.3`): claim one job at a time, on every node.
  createTranscodeRecurringJob(),
];
