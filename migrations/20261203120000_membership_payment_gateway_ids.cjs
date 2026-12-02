exports.shorthands = undefined;

exports.up = (pgm) => {
  pgm.addColumns("membership_payments", {
    gateway_payment_id: { type: "text" },
    gateway_trx_id: { type: "text" },
    refunded_at: { type: "timestamptz" },
    refund_reference: { type: "text" },
  });

  // A refunded row must carry a refund timestamp — never a bare status flip.
  pgm.addConstraint("membership_payments", "membership_payments_refunded_check", {
    check: "refunded_at IS NULL OR status = 'refunded'",
  });

  pgm.sql(
    `CREATE INDEX membership_payments_gateway_payment_id_idx ON public.membership_payments (gateway_payment_id)`,
  );
  // Supports the reconciliation "stale pending" scan (increment 4).
  pgm.sql(
    `CREATE INDEX membership_payments_status_created_idx ON public.membership_payments (status, created_at DESC)`,
  );
};

exports.down = (pgm) => {
  pgm.sql(`DROP INDEX IF EXISTS public.membership_payments_status_created_idx`);
  pgm.sql(`DROP INDEX IF EXISTS public.membership_payments_gateway_payment_id_idx`);
  pgm.dropConstraint("membership_payments", "membership_payments_refunded_check", { ifExists: true });
  pgm.dropColumns("membership_payments", [
    "gateway_payment_id",
    "gateway_trx_id",
    "refunded_at",
    "refund_reference",
  ]);
};
