exports.shorthands = undefined;

exports.up = (pgm) => {
  pgm.addColumn("membership_payments", {
    plan_code: { type: "text" },
  });
};

exports.down = (pgm) => {
  pgm.dropColumn("membership_payments", "plan_code");
};
