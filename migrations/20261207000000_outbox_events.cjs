/* eslint-disable camelcase */

// The `outbox_events` table is the transactional outbox (see
// `docs/archive/superpowers/specs/2026-12-07-transactional-outbox-design.md`). A domain write and
// its event commit together; an in-process relay claims pending rows with `FOR UPDATE SKIP LOCKED`
// and dispatches them to a handler registry. It follows the runbook's "add a new table" checklist
// (`docs/runbooks/database-roles-and-rls.md`): RLS enabled, a permissive `okkhor_app` policy, grants
// scoped to the runtime role, `anon`/`authenticated` revoked. Timestamps are `timestamptz`.

exports.shorthands = undefined;

// Published rows are write-once and only counted, so they are pruned after 30 days. `failed` rows
// (the dead-letter terminal state) are never auto-deleted; an operator inspects and replays them.
exports.PUBLISHED_RETENTION_DAYS = 30;

const PRUNE_JOB = "okkhor-outbox-prune";
// 00:15 Asia/Dhaka (18:15 UTC), nightly — offset from the vacuum job so they do not overlap.
const PRUNE_SCHEDULE = "15 18 * * *";

exports.up = (pgm) => {
  pgm.createTable("outbox_events", {
    id: { type: "text", primaryKey: true },
    type: { type: "text", notNull: true },
    payload: { type: "jsonb", notNull: true },
    dedupe_key: { type: "text" },
    status: { type: "text", notNull: true, default: "pending" },
    attempts: { type: "integer", notNull: true, default: 0 },
    available_at: { type: "timestamptz", notNull: true, default: pgm.func("now()") },
    locked_at: { type: "timestamptz" },
    last_error: { type: "text" },
    created_at: { type: "timestamptz", notNull: true, default: pgm.func("now()") },
    updated_at: { type: "timestamptz", notNull: true, default: pgm.func("now()") },
  });

  pgm.addConstraint(
    "outbox_events",
    "outbox_events_status_check",
    "CHECK (status IN ('pending', 'processing', 'published', 'failed'))",
  );

  // A repeated enqueue with the same dedupe key is a no-op (the append uses `ON CONFLICT DO
  // NOTHING`). The index is partial: rows with no dedupe key are always insertable.
  pgm.createIndex("outbox_events", ["dedupe_key"], {
    name: "outbox_events_dedupe_uidx",
    unique: true,
    where: "dedupe_key IS NOT NULL",
  });

  // The relay's claim scan: only pending rows, ordered by when they became available.
  pgm.createIndex("outbox_events", ["available_at"], {
    name: "outbox_events_claim_idx",
    where: "status = 'pending'",
  });

  pgm.sql(`
    ALTER TABLE public.outbox_events ENABLE ROW LEVEL SECURITY;
    REVOKE ALL ON public.outbox_events FROM PUBLIC;

    DROP POLICY IF EXISTS "outbox_events_app_all" ON public.outbox_events;
    CREATE POLICY "outbox_events_app_all"
      ON public.outbox_events
      AS PERMISSIVE FOR ALL TO okkhor_app
      USING (true) WITH CHECK (true);

    GRANT SELECT, INSERT, UPDATE, DELETE ON public.outbox_events TO okkhor_app;

    DO $do$
    DECLARE browser_role text;
    BEGIN
      FOR browser_role IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated') LOOP
        EXECUTE format('REVOKE ALL ON public.outbox_events FROM %I', browser_role);
      END LOOP;
    END
    $do$;
  `);

  // Retention: prune published rows after the retention window. Guarded by pg_cron availability
  // (the vanilla CI Postgres has no pg_cron); the table is always created, only the job is skipped.
  pgm.sql(`
    DO $do$
    BEGIN
      IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
        PERFORM cron.schedule('${PRUNE_JOB}', '${PRUNE_SCHEDULE}', $cron$
          DELETE FROM public.outbox_events
          WHERE status = 'published'
            AND updated_at < now() - interval '${exports.PUBLISHED_RETENTION_DAYS} days';
        $cron$);
      END IF;
    END
    $do$;
  `);
};

exports.down = (pgm) => {
  pgm.sql(`
    DO $do$
    BEGIN
      IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
        IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = '${PRUNE_JOB}') THEN
          PERFORM cron.unschedule('${PRUNE_JOB}');
        END IF;
      END IF;
    END
    $do$;
  `);

  pgm.dropTable("outbox_events");
};
