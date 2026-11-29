/* eslint-disable camelcase */

exports.shorthands = undefined;

exports.up = (pgm) => {
  pgm.createTable("announcements", {
    id: { type: "text", primaryKey: true },
    title: { type: "text", notNull: true },
    body: { type: "text", notNull: true },
    segment: { type: "text", notNull: true },
    channel: { type: "text", notNull: true },
    status: { type: "text", notNull: true },
    created_by: { type: "text", notNull: true },
    created_at: { type: "text", notNull: true },
    updated_at: { type: "text", notNull: true },
  });
};

exports.down = (pgm) => {
  pgm.dropTable("announcements");
};
