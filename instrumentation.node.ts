/**
 * Node.js-runtime server bootstrap — the composition root for background work.
 *
 * Next.js calls `register()` (in `instrumentation.ts`) once when a server instance boots; that hook
 * forwards to this module **only in the Node.js runtime**. Two in-process loops start here:
 *
 * - the `ADR-008` recurring-job runner, so the delivered-but-unscheduled weekly-roundups producer
 *   finally runs on a clock (`weekly-roundups-slice.md` §4.1, §14; `operational-calendar.md` §7, §10);
 * - the transactional-outbox relay, so a domain event appended inside a producer's transaction is
 *   delivered at least once (`transactional-outbox-design.md` §7).
 *
 * This module is imported dynamically and is therefore never reachable from the edge compilation —
 * see the guard in `instrumentation.ts`. That matters because the graph below reaches `pg` and
 * `redis`, which pull bare Node builtins (`fs`, `net`, `stream`) the edge bundle cannot resolve.
 *
 * Each start additionally sits behind two guards:
 *
 * - **not during `next build`** — a production build must not start a background timer;
 * - **per-loop switch** — `OPERATIONAL_SCHEDULER_ENABLED=false` / `OUTBOX_RELAY_ENABLED=false`
 *   (see `docs/configuration.md`) turn a loop off without a code change.
 *
 * ## The scheduler leader lock
 *
 * The runner's last-attempt map is process-local, so running it on two replicas would run every job
 * twice. When a database is configured the runner is therefore given a Postgres **advisory-lock**
 * leader lock: the first replica to acquire it runs the jobs, every other replica is a standby that
 * takes over if the leader's connection drops. With no database (memory-mode development) there is
 * no lock — the single-process assumption is then explicit and local.
 */
export async function registerNode(): Promise<void> {
  const notBuilding = process.env.NEXT_PHASE !== "phase-production-build";
  const schedulerEnabled = process.env.OPERATIONAL_SCHEDULER_ENABLED !== "false";

  const { setSchedulerStatus } = await import("@/app/scheduler/scheduler-status");

  if (!notBuilding || !schedulerEnabled) {
    setSchedulerStatus({ state: "disabled", leader: null });

    if (notBuilding && process.env.OPERATIONAL_SCHEDULER_ENABLED === "false") {
      const { createLogger } = await import("@/src/modules/platform/infrastructure/logger");
      createLogger("scheduler").info("Scheduler disabled by OPERATIONAL_SCHEDULER_ENABLED.");
    }
  } else {
    const [{ startRecurringJobs }, { scheduledJobs }, { createLogger }] = await Promise.all([
      import("@/app/scheduler/recurring-job-runner"),
      import("@/app/scheduler/scheduled-jobs"),
      import("@/src/modules/platform/infrastructure/logger"),
    ]);

    // A leader lock only makes sense with a database to lock in; memory mode runs lock-free.
    const leaderLock = process.env.DATABASE_URL
      ? (await import("@/src/modules/platform/infrastructure/postgres-leader-lock")).createPostgresLeaderLock(
          "okkhor-scheduler-leader",
        )
      : undefined;

    startRecurringJobs({ jobs: scheduledJobs, leaderLock });

    createLogger("scheduler").info("Started recurring jobs.", {
      jobs: scheduledJobs.length,
      leaderLock: leaderLock !== undefined,
    });
  }

  if (notBuilding) {
    const { assertNotificationDeliveryConfigured } = await import(
      "@/src/modules/platform/domain/notification-channel-config"
    );

    assertNotificationDeliveryConfigured();
  }

  if (notBuilding) {
    const { isOutboxEnabled, readOutboxRelayOptions } = await import("@/app/outbox/relay-config");

    if (isOutboxEnabled()) {
      const [{ startOutboxRelay }, { outboxHandlers }, { createLogger }] = await Promise.all([
        import("@/app/outbox/relay"),
        import("@/app/outbox/handlers"),
        import("@/src/modules/platform/infrastructure/logger"),
      ]);

      startOutboxRelay({ handlers: outboxHandlers, ...readOutboxRelayOptions() });
      createLogger("outbox.relay").info("Started outbox relay.");
    }
  }
}
