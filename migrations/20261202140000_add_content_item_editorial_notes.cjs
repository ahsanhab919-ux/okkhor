exports.shorthands = undefined;

exports.up = (pgm) => {
  pgm.addColumns("content_items", {
    notes_en: { type: "text" },
    notes_bn: { type: "text" },
  });
};

exports.down = (pgm) => {
  pgm.dropColumns("content_items", ["notes_en", "notes_bn"], { ifExists: true });
};
