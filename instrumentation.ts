/**
 * Next.js server bootstrap — the composition root for the in-process scheduler.
 *
 * Next.js calls `register()` once when a server instance boots. That is where the `ADR-008`
 * recurring-job runner is started, so the delivered-but-unscheduled weekly-roundups producer
 * finally runs on a clock (`weekly-roundups-slice.md` §4.1, §14;
 * `operational-calendar.md` §7, §10).
 *
 * The whole start lives behind a **single positive guard** whose first term is
 * `process.env.NEXT_RUNTIME === "nodejs"`. Next.js substitutes that value per compilation, so the
 * edge build folds the condition to `false` and never pulls the Node-only producer graph (the
 * `jsonwebtoken`/`crypto` chain behind `identity`) into the edge bundle. The other two terms:
 *
 * - **not during `next build`** — a production build must not start a background timer;
 * - **not when disabled** — `OPERATIONAL_SCHEDULER_ENABLED=false` (see `docs/configuration.md`)
 *   turns the scheduler off without a code change, keeping `ADR-008`'s advisory posture reversible.
 */
export async function register(): Promise<void> {
  if (
    process.env.NEXT_RUNTIME === "nodejs" &&
    process.env.NEXT_PHASE !== "phase-production-build" &&
    process.env.OPERATIONAL_SCHEDULER_ENABLED !== "false"
  ) {
    const [{ startRecurringJobs }, { scheduledJobs }] = await Promise.all([
      import("@/app/scheduler/recurring-job-runner"),
      import("@/app/scheduler/scheduled-jobs"),
    ]);

    startRecurringJobs({ jobs: scheduledJobs });

    console.info(`[scheduler] Started ${scheduledJobs.length} recurring job(s).`);
  }

  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.NEXT_PHASE !== "phase-production-build") {
    const { assertNotificationDeliveryConfigured } = await import(
      "@/src/modules/platform/domain/notification-channel-config"
    );

    assertNotificationDeliveryConfigured();
  }
}
