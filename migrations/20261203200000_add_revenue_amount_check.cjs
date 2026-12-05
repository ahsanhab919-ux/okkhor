/* eslint-disable camelcase */

// P2: `revenue_entries.amount` is the only unguarded monetary column — the domain already requires
// a positive whole-taka value (`payment-schemas.ts` → `.positive()`), and `membership_payments`
// carries the equivalent `CHECK (amount_minor > 0)`. This adds the matching DB-level guard.

exports.shorthands = undefined;

exports.up = (pgm) => {
  pgm.sql(
    `ALTER TABLE public."revenue_entries"
       ADD CONSTRAINT "revenue_entries_amount_positive"
       CHECK ("amount" > 0);`,
  );
};

exports.down = (pgm) => {
  pgm.sql(`ALTER TABLE public."revenue_entries"
             DROP CONSTRAINT IF EXISTS "revenue_entries_amount_positive";`);
};
