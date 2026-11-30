exports.shorthands = undefined;

/**
 * Aligns secondary indexes across domain tables with production WHERE/ORDER BY queries, including
 * a GIN index on `auth_users(roles)` for bounded `/scholars` lookups and partial unread-count
 * index on `notifications`.
 */
exports.up = (pgm) => {
  pgm.createIndex("auth_users", "roles", {
    name: "auth_users_roles_gin_idx",
    method: "gin",
    ifNotExists: true,
  });

  pgm.createIndex("admin_tasks", [{ name: "updated_at", sort: "DESC" }, { name: "id", sort: "DESC" }], {
    name: "admin_tasks_updated_id_idx",
    ifNotExists: true,
  });

  pgm.createIndex(
    "scholar_verifications",
    ["status", { name: "updated_at", sort: "DESC" }, { name: "id", sort: "DESC" }],
    {
      name: "scholar_verifications_status_updated_id_idx",
      ifNotExists: true,
    },
  );

  pgm.createIndex("notifications", "recipient_id", {
    name: "notifications_recipient_unread_idx",
    where: "read_at IS NULL",
    ifNotExists: true,
  });

  pgm.createIndex(
    "community_replies",
    ["moderation_state", { name: "created_at", sort: "DESC" }, { name: "id", sort: "DESC" }],
    {
      name: "community_replies_moderation_created_id_idx",
      ifNotExists: true,
    },
  );

  pgm.createIndex("feedback_submissions", [{ name: "created_at", sort: "DESC" }, { name: "id", sort: "DESC" }], {
    name: "feedback_submissions_created_id_idx",
    ifNotExists: true,
  });

  pgm.createIndex("curriculum_units", [{ name: "created_at", sort: "DESC" }, { name: "id", sort: "DESC" }], {
    name: "curriculum_units_created_id_idx",
    ifNotExists: true,
  });

  pgm.createIndex("revenue_entries", [{ name: "recorded_at", sort: "DESC" }, { name: "id", sort: "DESC" }], {
    name: "revenue_entries_recorded_id_idx",
    ifNotExists: true,
  });

  pgm.createIndex("video_productions", [{ name: "created_at", sort: "DESC" }, { name: "id", sort: "DESC" }], {
    name: "video_productions_created_id_idx",
    ifNotExists: true,
  });

  pgm.createIndex("announcements", [{ name: "created_at", sort: "DESC" }, { name: "id", sort: "DESC" }], {
    name: "announcements_created_id_idx",
    ifNotExists: true,
  });
};

exports.down = (pgm) => {
  pgm.dropIndex("announcements", [], { name: "announcements_created_id_idx", ifExists: true });
  pgm.dropIndex("video_productions", [], { name: "video_productions_created_id_idx", ifExists: true });
  pgm.dropIndex("revenue_entries", [], { name: "revenue_entries_recorded_id_idx", ifExists: true });
  pgm.dropIndex("curriculum_units", [], { name: "curriculum_units_created_id_idx", ifExists: true });
  pgm.dropIndex("feedback_submissions", [], { name: "feedback_submissions_created_id_idx", ifExists: true });
  pgm.dropIndex("community_replies", [], { name: "community_replies_moderation_created_id_idx", ifExists: true });
  pgm.dropIndex("notifications", [], { name: "notifications_recipient_unread_idx", ifExists: true });
  pgm.dropIndex("scholar_verifications", [], { name: "scholar_verifications_status_updated_id_idx", ifExists: true });
  pgm.dropIndex("admin_tasks", [], { name: "admin_tasks_updated_id_idx", ifExists: true });
  pgm.dropIndex("auth_users", [], { name: "auth_users_roles_gin_idx", ifExists: true });
};
