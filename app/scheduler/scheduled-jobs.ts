import { deliverMembershipExpiryReminders } from "@/app/api/membership/notify-producers";
import { deliverWeeklyRoundups } from "@/app/api/notifications/roundup-producers";

import type { RecurringJob } from "./recurring-job-runner";
import { createContentTrashPurgeRecurringJob } from "./content-trash-purge-runner";
import { createEpisodeTrashPurgeRecurringJob } from "./episode-trash-purge-runner";
import { createQoeRollupRecurringJob } from "./qoe-rollup-runner";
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

/** One day — the membership-expiry reminder cadence (`account-identity-hub-design.md` §5.4). */
const ONE_DAY_MS = 24 * 60 * 60 * 1000;

/** Daily sweep: reminds members whose access ends within `EXPIRY_REMINDER_DAYS` (`§5.4`). */
function createMembershipExpiryJob(): RecurringJob {
  return {
    name: "membership-expiring",
    intervalMs: ONE_DAY_MS,
    run: (now) => deliverMembershipExpiryReminders(now),
  };
}

export const scheduledJobs: RecurringJob[] = [
  {
    name: "weekly-roundups",
    intervalMs: ONE_WEEK_MS,
    run: (now) => deliverWeeklyRoundups(now),
  },
  // The membership-expiry sweep (`§5.4`): one reminder per member per expiry date, idempotent.
  createMembershipExpiryJob(),
  // The self-hosted HLS ladder (`§4.3`): claim one job at a time, on every node.
  createTranscodeRecurringJob(),
  // The K2 QoE rollup (`§6.5`): drain one bounded batch and materialize it, on every node.
  createQoeRollupRecurringJob(),
  // The creator-trash purge (`§5.4`): delete the author's own removals once the window has elapsed.
  createContentTrashPurgeRecurringJob(),
  // The episode creator-trash purge (`§5.4`): delete the author's own removals once the window has elapsed.
  createEpisodeTrashPurgeRecurringJob(),
];
