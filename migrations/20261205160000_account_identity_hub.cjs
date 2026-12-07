/* eslint-disable camelcase */

// WP2 — Devices & Plans (§4.2). Adds device metadata, the membership tier (+ plan code), the
// notification `category` (for WP3 grouping), the per-category notification toggles (D8), and the
// `playback_streams` concurrency ledger. All `*_at` columns are `timestamptz`, matching the
// normalized convention (20261205120000). The new table follows the runbook checklist with the
// corrected `TO okkhor_app` policy scoping (20261204140000), not the superseded role-less policy.

exports.shorthands = undefined;

exports.up = (pgm) => {
  // --- auth_devices: device metadata for the /account/devices cards (§4.2) ---
  pgm.addColumns("auth_devices", {
    device_type: { type: "text", notNull: true, default: "other" },
    device_name: { type: "text" },
    user_agent: { type: "text" },
    first_seen_at: { type: "timestamptz" },
    last_ip: { type: "text" },
  });
  // Existing rows: their first-seen instant is their creation instant (`created_at` is already
  // `timestamptz`, so the assignment is type-correct).
  pgm.sql("UPDATE auth_devices SET first_seen_at = created_at WHERE first_seen_at IS NULL");

  // --- memberships: tier + plan_code so the plan surfaces can name the tier (§4.2, D11) ---
  pgm.addColumns("memberships", {
    tier: { type: "text" },
    plan_code: { type: "text" },
  });

  // --- notifications: category for the WP3 preference grouping (§4.2) ---
  pgm.addColumns("notifications", {
    category: { type: "text" },
  });
  pgm.createIndex("notifications", ["recipient_id", "category", "created_at"], {
    name: "notifications_recipient_category_idx",
  });

  // --- member_preferences: per-category notification toggles (§4.2, D8) ---
  pgm.addColumns("member_preferences", {
    notify_security: { type: "boolean", notNull: true, default: true },
    notify_membership: { type: "boolean", notNull: true, default: true },
    notify_content: { type: "boolean", notNull: true, default: true },
    notify_community: { type: "boolean", notNull: true, default: true },
    notify_sessions: { type: "boolean", notNull: true, default: true },
  });

  // --- playback_streams: the concurrency ledger (§4.2, D5) ---
  pgm.createTable("playback_streams", {
    id: { type: "text", primaryKey: true },
    user_id: {
      type: "text",
      notNull: true,
      references: "auth_users(id)",
      onDelete: "CASCADE",
    },
    device_id: { type: "text", references: "auth_devices(id)", onDelete: "SET NULL" },
    episode_id: { type: "uuid", references: "episodes(id)", onDelete: "SET NULL" },
    started_at: { type: "timestamptz", notNull: true },
    last_heartbeat_at: { type: "timestamptz", notNull: true },
    ended_at: { type: "timestamptz" },
  });
  pgm.createIndex("playback_streams", ["user_id", "ended_at"], {
    name: "playback_streams_user_active_idx",
  });

  // --- runbook checklist for the new table (grants + RLS + the corrected policy scoping) ---
  pgm.sql(
    "DO $$ BEGIN IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'okkhor_app') THEN GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE playback_streams TO okkhor_app; END IF; END $$;",
  );
  pgm.sql("ALTER TABLE playback_streams ENABLE ROW LEVEL SECURITY");
  pgm.sql("REVOKE ALL ON public.playback_streams FROM PUBLIC");
  pgm.sql(`
    DO $do$
    DECLARE browser_role text;
    BEGIN
      FOR browser_role IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated') LOOP
        EXECUTE format('REVOKE ALL ON public.playback_streams FROM %I', browser_role);
      END LOOP;
    END
    $do$;
  `);
  pgm.sql(`
    CREATE POLICY "playback_streams_app_all"
      ON public."playback_streams"
      AS PERMISSIVE FOR ALL TO okkhor_app
      USING (true) WITH CHECK (true);
  `);
};

exports.down = (pgm) => {
  pgm.sql('DROP POLICY IF EXISTS "playback_streams_app_all" ON public."playback_streams";');
  pgm.dropTable("playback_streams");

  pgm.dropColumns("member_preferences", [
    "notify_security",
    "notify_membership",
    "notify_content",
    "notify_community",
    "notify_sessions",
  ]);
  pgm.dropIndex("notifications", ["recipient_id", "category", "created_at"], {
    ifExists: true,
    name: "notifications_recipient_category_idx",
  });
  pgm.dropColumns("notifications", ["category"]);
  pgm.dropColumns("memberships", ["tier", "plan_code"]);
  pgm.dropColumns("auth_devices", [
    "device_type",
    "device_name",
    "user_agent",
    "first_seen_at",
    "last_ip",
  ]);
};
