/* eslint-disable camelcase */

exports.shorthands = undefined;

exports.up = (pgm) => {
  pgm.createTable("video_productions", {
    id: { type: "text", primaryKey: true },
    title: { type: "text", notNull: true },
    language: { type: "text", notNull: true },
    format: { type: "text", notNull: true },
    status: { type: "text", notNull: true },
    created_by: { type: "text", notNull: true },
    created_at: { type: "text", notNull: true },
    updated_at: { type: "text", notNull: true },
  });
};

exports.down = (pgm) => {
  pgm.dropTable("video_productions");
};
