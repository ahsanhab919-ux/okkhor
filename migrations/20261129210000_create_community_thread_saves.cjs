/* eslint-disable camelcase */

exports.shorthands = undefined;

exports.up = (pgm) => {
  pgm.createTable(
    "community_thread_saves",
    {
      thread_id: { type: "text", notNull: true },
      user_id: { type: "text", notNull: true },
      saved_at: { type: "text", notNull: true },
    },
    {
      // The idempotency guarantee: a member holds at most one save per thread, so a re-save is a
      // no-op rather than a second row (`thread-saves-slice.md` §5, §9).
      constraints: { primaryKey: ["thread_id", "user_id"] },
    },
  );

  // The `?saved=1` read lists a member's saved threads newest-saved first, so this index serves the
  // per-user read; the primary key already covers the `thread_id` lookup
  // (`thread-saves-slice.md` §9).
  pgm.createIndex("community_thread_saves", ["user_id", "saved_at", "thread_id"], {
    name: "community_thread_saves_user_id_saved_at_thread_id_idx",
  });
};

exports.down = (pgm) => {
  pgm.dropIndex("community_thread_saves", ["user_id", "saved_at", "thread_id"], {
    ifExists: true,
    name: "community_thread_saves_user_id_saved_at_thread_id_idx",
  });

  pgm.dropTable("community_thread_saves");
};
