-- Per-draft ownership for episodes (episode authoring authorization fix).
--
-- An episode draft is owned by the staff member who created it. Until now the authoring path
-- checked only roles (`assertCanPrepare`), so any scholar could edit any other scholar's draft;
-- `author_id` records the owner so the application can restrict a draft mutation to the owner or
-- an administrator. The column is nullable because rows written before this migration carry no
-- attribution: an unattributed episode is editable by an administrator only, exactly as the
-- content-item scope resolves an item whose author is unknown.
--
-- The new column inherits the table's existing RLS posture and role grants — `episodes` already
-- has RLS enabled, the `okkhor_app` ALL policy, and its GRANT/REVOKE block from the baseline — so
-- no new policy, GRANT, or REVOKE is issued here. Adding a column changes neither row visibility
-- nor table privileges, and re-issuing the baseline policy would fail on a fresh re-run.

ALTER TABLE "public"."episodes"
  ADD COLUMN "author_id" text;

-- Backfill: an episode explains the research item it links, so that item's author owns the draft.
UPDATE "public"."episodes" e
  SET author_id = c.author_id
  FROM "public"."content_items" c
  WHERE e.research_item_id = c.id
    AND e.author_id IS NULL;

CREATE INDEX episodes_author_id_idx ON public.episodes USING btree (author_id);
