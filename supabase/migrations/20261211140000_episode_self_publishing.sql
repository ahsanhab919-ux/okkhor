-- Episode self-publishing: remove the separate publishing-permission system, back the video link
-- with an owned media asset, and record a per-author "hold for review" preference.
--
-- This is the schema half of the self-publishing workflow. Three changes:
--   1. `episode_publishers` is dropped. Publishing is no longer a separate grant: an episode's owner
--      publishes their own episode directly, and an administrator retains unrestricted authority.
--   2. `episodes.video_asset_id` records the media asset the episode plays. The application resolves
--      the asset, verifies the owning batch belongs to the episode's author, and derives the
--      delivery reference from it — replacing the free-text `video_reference` as the client's input.
--      `video_reference` is retained (now server-derived) because the HLS lane and the publish CHECK
--      still read it, and existing rows carry it.
--   3. `episode_publishing_preferences` carries the optional per-author "hold for review" toggle.
--      A row exists only for authors an administrator has opted into review; absence means the
--      default — self-publish. This keeps the default off without writing a row per member.

-- 1. Remove the separate publishing-permission system. `CASCADE` drops the table's foreign keys,
--    index, RLS policy, and grants along with it.
DROP TABLE IF EXISTS "public"."episode_publishers" CASCADE;

-- 2. The owned video link. Nullable: drafts and legacy rows predate it; the service requires it to
--    publish, and the ownership check runs whenever it is set.
ALTER TABLE "public"."episodes"
  ADD COLUMN "video_asset_id" text;

ALTER TABLE "public"."episodes"
  ADD CONSTRAINT "episodes_video_asset_id_fkey"
  FOREIGN KEY ("video_asset_id") REFERENCES public.media_assets(id);

CREATE INDEX episodes_video_asset_id_idx ON public.episodes USING btree (video_asset_id);

-- 3. The per-author "hold for review" preference (default off — self-publish). Mirrors the payout
--    table's RLS/GRANT posture so the episodes module reads and writes it through `okkhor_app`.
CREATE TABLE "public"."episode_publishing_preferences" (
  "author_id"       text                     NOT NULL,
  "hold_for_review" boolean                  NOT NULL DEFAULT false,
  "updated_at"      timestamp with time zone NOT NULL DEFAULT now(),
  "updated_by"      text,
  CONSTRAINT "episode_publishing_preferences_pkey" PRIMARY KEY ("author_id")
);

ALTER TABLE "public"."episode_publishing_preferences"
  ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE "public"."episode_publishing_preferences" FROM "anon", "authenticated";

ALTER TABLE "public"."episode_publishing_preferences"
  ADD CONSTRAINT "episode_publishing_preferences_author_id_fkey"
  FOREIGN KEY ("author_id") REFERENCES public.auth_users(id) ON DELETE CASCADE;

ALTER TABLE "public"."episode_publishing_preferences"
  ADD CONSTRAINT "episode_publishing_preferences_updated_by_fkey"
  FOREIGN KEY ("updated_by") REFERENCES public.auth_users(id) ON DELETE SET NULL;

CREATE POLICY "episode_publishing_preferences_app_all" ON "public"."episode_publishing_preferences"
  FOR ALL
  TO "okkhor_app"
  USING (true)
  WITH CHECK (true);

GRANT DELETE, INSERT, SELECT, UPDATE ON TABLE "public"."episode_publishing_preferences" TO "okkhor_app";

REVOKE ALL ON TABLE "public"."episode_publishing_preferences" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."episode_publishing_preferences" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."episode_publishing_preferences" TO "service_role";
