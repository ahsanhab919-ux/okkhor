-- Adds an optional attribution of a revenue entry to a scholar's channel, so a scholar's
-- creator-scoped Analytics and Wallet can resolve their own channel income. Unattributed platform
-- revenue stays NULL.

ALTER TABLE "public"."revenue_entries"
  ADD COLUMN "attributed_scholar_id" text;

CREATE INDEX revenue_entries_attributed_scholar_idx
  ON public.revenue_entries USING btree (attributed_scholar_id, recorded_at DESC, id DESC);
