-- Archive `episode_publishers` before `20261211140000_episode_self_publishing.sql` drops it.
--
-- That later migration is already applied on QA, so this file is not edited into it. It is ordered
-- first (and `db:migrate` pushes with `--include-all`) so a database that has not yet dropped the
-- table copies every row, then drops the table with no CASCADE. On QA the table is already gone
-- and was empty of production rows; the copy is then a no-op and this migration only creates the
-- archive.
--
-- Own indexes, policies, and constraints are removed with the table. An outside dependent would
-- make the plain DROP fail closed instead of taking that dependent with it.
--
-- Restore the live table from the archive (forward-only migrations have no down script):
--
--   CREATE TABLE "public"."episode_publishers" (
--     "user_id"    text                     NOT NULL,
--     "granted_by" text                     NOT NULL,
--     "granted_at" timestamp with time zone NOT NULL DEFAULT now(),
--     CONSTRAINT "episode_publishers_pkey" PRIMARY KEY (user_id)
--   );
--   ALTER TABLE "public"."episode_publishers" ENABLE ROW LEVEL SECURITY;
--   REVOKE ALL ON TABLE "public"."episode_publishers" FROM "anon", "authenticated";
--   ALTER TABLE "public"."episode_publishers"
--     ADD CONSTRAINT "episode_publishers_granted_by_fkey" FOREIGN KEY (granted_by) REFERENCES public.auth_users(id);
--   ALTER TABLE "public"."episode_publishers"
--     ADD CONSTRAINT "episode_publishers_user_id_fkey" FOREIGN KEY (user_id) REFERENCES public.auth_users(id) ON DELETE CASCADE;
--   CREATE INDEX episode_publishers_granted_by_idx ON public.episode_publishers USING btree (granted_by);
--   CREATE POLICY "episode_publishers_app_all" ON "public"."episode_publishers"
--     FOR ALL TO "okkhor_app" USING (true) WITH CHECK (true);
--   GRANT DELETE, INSERT, SELECT, UPDATE ON TABLE "public"."episode_publishers" TO "okkhor_app";
--   INSERT INTO "public"."episode_publishers" (user_id, granted_by, granted_at)
--   SELECT user_id, granted_by, granted_at FROM public.episode_publishers_archive;

CREATE TABLE "public"."episode_publishers_archive" (
  "user_id"     text                     NOT NULL,
  "granted_by"  text                     NOT NULL,
  "granted_at"  timestamp with time zone NOT NULL,
  "archived_at" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "episode_publishers_archive_pkey" PRIMARY KEY ("user_id")
);

ALTER TABLE "public"."episode_publishers_archive"
  ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE "public"."episode_publishers_archive" FROM "anon", "authenticated";

CREATE POLICY "episode_publishers_archive_app_all" ON "public"."episode_publishers_archive"
  FOR ALL
  TO "okkhor_app"
  USING (true)
  WITH CHECK (true);

-- The application reads the archive; it does not grant or rewrite the retired permission rows.
GRANT SELECT ON TABLE "public"."episode_publishers_archive" TO "okkhor_app";

REVOKE ALL ON TABLE "public"."episode_publishers_archive" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."episode_publishers_archive" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."episode_publishers_archive" TO "service_role";

DO $$
BEGIN
  IF to_regclass('public.episode_publishers') IS NOT NULL THEN
    INSERT INTO public.episode_publishers_archive (user_id, granted_by, granted_at)
    SELECT user_id, granted_by, granted_at
    FROM public.episode_publishers
    ON CONFLICT (user_id) DO NOTHING;

    DROP TABLE public.episode_publishers;
  END IF;
END $$;
