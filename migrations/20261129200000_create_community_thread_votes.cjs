/* eslint-disable camelcase */

exports.shorthands = undefined;

exports.up = (pgm) => {
  pgm.createTable(
    "community_thread_votes",
    {
      thread_id: { type: "text", notNull: true },
      voter_id: { type: "text", notNull: true },
      value: { type: "integer", notNull: true },
      created_at: { type: "text", notNull: true },
      updated_at: { type: "text", notNull: true },
    },
    {
      // The idempotency guarantee: a member holds at most one vote per thread, so a change of mind
      // updates the row rather than adding a second one (`community-ranking-slice.md` §5, §9).
      constraints: { primaryKey: ["thread_id", "voter_id"] },
    },
  );

  // The hub seeds each card's arrow state by loading the viewer's own votes across the visible
  // threads. The primary key already covers `thread_id` lookups (the score aggregation), so this
  // index serves the per-voter read (`community-ranking-slice.md` §9).
  pgm.createIndex("community_thread_votes", ["voter_id", "thread_id"], {
    name: "community_thread_votes_voter_id_idx",
  });
};

exports.down = (pgm) => {
  pgm.dropTable("community_thread_votes", { ifExists: true });
};
