exports.shorthands = undefined;

exports.up = (pgm) => {
  pgm.addColumns("content_items", {
    review_note: { type: "text" },
    reviewed_by: { type: "text" },
    submitted_at: { type: "text" },
    reviewed_at: { type: "text" },
  });
};

exports.down = (pgm) => {
  pgm.dropColumns("content_items", ["review_note", "reviewed_by", "submitted_at", "reviewed_at"], {
    ifExists: true,
  });
};
