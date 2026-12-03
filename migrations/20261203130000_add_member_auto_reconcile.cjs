exports.shorthands = undefined;

/**
 * Adds the member opt-in that gates the billing-page payment re-check. Defaults to `false`:
 * members reconcile with bKash manually in Bangladesh, so the automatic check is never silent.
 */
exports.up = (pgm) => {
  pgm.addColumns("member_preferences", {
    auto_reconcile_payments: { type: "boolean", notNull: true, default: false },
  });
};

exports.down = (pgm) => {
  pgm.dropColumns("member_preferences", ["auto_reconcile_payments"]);
};
