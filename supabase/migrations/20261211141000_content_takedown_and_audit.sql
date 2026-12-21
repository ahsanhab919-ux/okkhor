-- Admin takedown + the immutable content audit trail.
--
-- Two changes:
--   1. `episodes` and `content_items` gain a terminal `removed` state so an administrator can take
--      down any content immediately (copyright, abuse, or policy). `episodes` already constrains
--      `status`, so its membership CHECK is widened; `content_items.status` is unconstrained text.
--      The `removed_by`/`removal_reason` columns record the decision; `removed_at` stamps it and is
--      required whenever the status is `removed`.
--   2. `content_audit_events` is an append-only ledger of every publish, unpublish, and takedown of
--      an episode or research item — who, when, and why. It is immutable at the grant level: the
--      application role may `INSERT` and `SELECT` but never `UPDATE` or `DELETE`.

-- 1a. Episode takedown.
ALTER TABLE "public"."episodes"
  ADD COLUMN "removed_at" timestamp with time zone,
  ADD COLUMN "removed_by" text,
  ADD COLUMN "removal_reason" text;

ALTER TABLE "public"."episodes"
  DROP CONSTRAINT IF EXISTS "episodes_status_check";

ALTER TABLE "public"."episodes"
  ADD CONSTRAINT "episodes_status_check"
  CHECK ((status = ANY (ARRAY['draft'::text, 'submitted'::text, 'under_review'::text, 'changes_requested'::text, 'published'::text, 'removed'::text])));

ALTER TABLE "public"."episodes"
  ADD CONSTRAINT "episodes_removed_check"
  CHECK (((status <> 'removed'::text) OR (removed_at IS NOT NULL)));

ALTER TABLE "public"."episodes"
  ADD CONSTRAINT "episodes_removed_by_fkey"
  FOREIGN KEY ("removed_by") REFERENCES public.auth_users(id) ON DELETE SET NULL;

-- 1b. Research-item takedown. `content_items.status` has no CHECK constraint, so only the columns
--     and their foreign key are added here.
ALTER TABLE "public"."content_items"
  ADD COLUMN "removed_at" timestamp with time zone,
  ADD COLUMN "removed_by" text,
  ADD COLUMN "removal_reason" text;

ALTER TABLE "public"."content_items"
  ADD CONSTRAINT "content_items_removed_by_fkey"
  FOREIGN KEY ("removed_by") REFERENCES public.auth_users(id) ON DELETE SET NULL;

-- 2. The immutable content audit ledger.
CREATE TABLE "public"."content_audit_events" (
  "id"          text                     NOT NULL,
  "entity_type" text                     NOT NULL,
  "entity_id"   text                     NOT NULL,
  "action"      text                     NOT NULL,
  "actor_id"    text,
  "reason"      text,
  "details"     jsonb                    NOT NULL DEFAULT '{}'::jsonb,
  "created_at"  timestamp with time zone NOT NULL,
  CONSTRAINT "content_audit_events_pkey" PRIMARY KEY (id),
  CONSTRAINT "content_audit_events_entity_type_check"
    CHECK ((entity_type = ANY (ARRAY['episode'::text, 'content_item'::text]))),
  CONSTRAINT "content_audit_events_action_check"
    CHECK ((action = ANY (ARRAY['episode.published'::text, 'episode.unpublished'::text, 'episode.removed'::text, 'content_item.published'::text, 'content_item.unpublished'::text, 'content_item.removed'::text]))),
  CONSTRAINT "content_audit_events_actor_id_fkey"
    FOREIGN KEY ("actor_id") REFERENCES public.auth_users(id) ON DELETE SET NULL
);

ALTER TABLE "public"."content_audit_events"
  ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE "public"."content_audit_events" FROM "anon", "authenticated";

CREATE INDEX content_audit_events_entity_idx
  ON public.content_audit_events USING btree (entity_type, entity_id, created_at DESC, id DESC);

CREATE INDEX content_audit_events_created_idx
  ON public.content_audit_events USING btree (created_at DESC, id DESC);

CREATE INDEX content_audit_events_actor_idx
  ON public.content_audit_events USING btree (actor_id, created_at DESC);

CREATE POLICY "content_audit_events_app_all" ON "public"."content_audit_events"
  FOR ALL
  TO "okkhor_app"
  USING (true)
  WITH CHECK (true);

-- Append-only: the application role may add and read rows, never rewrite or delete them.
GRANT INSERT, SELECT ON TABLE "public"."content_audit_events" TO "okkhor_app";

REVOKE UPDATE, DELETE, TRUNCATE ON TABLE "public"."content_audit_events" FROM "okkhor_app";

REVOKE ALL ON TABLE "public"."content_audit_events" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."content_audit_events" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."content_audit_events" TO "service_role";
