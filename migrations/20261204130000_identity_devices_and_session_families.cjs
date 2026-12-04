/* eslint-disable camelcase */

exports.shorthands = undefined;

exports.up = (pgm) => {
  pgm.addColumns("auth_sessions", {
    family_id: { type: "text" },
    parent_session_id: { type: "text" },
    rotated_at: { type: "text" },
    last_seen_at: { type: "text" },
    revoke_reason: { type: "text" },
    device_id: { type: "text" },
  });

  // Backfill so the two non-null columns are safe on existing rows: each legacy row is its own family
  // root, and its last-seen instant is its creation instant.
  pgm.sql("UPDATE auth_sessions SET family_id = id WHERE family_id IS NULL");
  pgm.sql("UPDATE auth_sessions SET last_seen_at = created_at WHERE last_seen_at IS NULL");

  pgm.alterColumn("auth_sessions", "family_id", { notNull: true });
  pgm.alterColumn("auth_sessions", "last_seen_at", { notNull: true });

  pgm.createIndex("auth_sessions", "family_id", { name: "auth_sessions_family_id_idx" });

  pgm.createTable("auth_devices", {
    id: { type: "text", primaryKey: true },
    user_id: {
      type: "text",
      notNull: true,
      references: "auth_users(id)",
      onDelete: "CASCADE",
    },
    device_hash: { type: "text", notNull: true },
    created_at: { type: "text", notNull: true },
    last_seen_at: { type: "text", notNull: true },
  });

  pgm.addConstraint("auth_devices", "auth_devices_user_id_device_hash_key", {
    unique: ["user_id", "device_hash"],
  });

  pgm.sql(
    "DO $$ BEGIN IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'okkhor_app') THEN GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE auth_devices TO okkhor_app; END IF; END $$;",
  );
  pgm.sql("ALTER TABLE auth_devices ENABLE ROW LEVEL SECURITY");
  pgm.sql(
    'CREATE POLICY "auth_devices_app_all" ON auth_devices FOR ALL USING (true) WITH CHECK (true)',
  );
};

exports.down = (pgm) => {
  pgm.sql('DROP POLICY IF EXISTS "auth_devices_app_all" ON auth_devices');
  pgm.dropTable("auth_devices");
  pgm.dropIndex("auth_sessions", "family_id", { name: "auth_sessions_family_id_idx" });
  pgm.dropColumns("auth_sessions", [
    "family_id",
    "parent_session_id",
    "rotated_at",
    "last_seen_at",
    "revoke_reason",
    "device_id",
  ]);
};
