/* eslint-disable camelcase */

exports.shorthands = undefined;

exports.up = (pgm) => {
  pgm.createTable("revenue_entries", {
    id: { type: "text", primaryKey: true },
    label: { type: "text", notNull: true },
    source: { type: "text", notNull: true },
    amount: { type: "integer", notNull: true },
    status: { type: "text", notNull: true },
    recorded_by: { type: "text", notNull: true },
    recorded_at: { type: "text", notNull: true },
    updated_at: { type: "text", notNull: true },
  });
};

exports.down = (pgm) => {
  pgm.dropTable("revenue_entries");
};
