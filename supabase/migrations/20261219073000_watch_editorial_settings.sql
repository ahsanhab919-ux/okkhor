-- Admin-controlled editorial spotlight for the Watch catalog (`/archive`).
-- Stores the single discipline promoted in the Watch Spotlight section (`NULL` = Auto,
-- falling back to the most-populated discipline).

CREATE TABLE IF NOT EXISTS "public"."watch_editorial_settings" (
  "id"                   text                     NOT NULL DEFAULT 'default',
  "spotlight_discipline" text,
  "updated_at"           timestamp with time zone NOT NULL DEFAULT now(),
  "updated_by"           text,
  CONSTRAINT "watch_editorial_settings_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "watch_editorial_settings_singleton_check" CHECK (("id" = 'default'))
);

ALTER TABLE "public"."watch_editorial_settings"
  ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE "public"."watch_editorial_settings" FROM "anon", "authenticated";

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'watch_editorial_settings_updated_by_fkey'
  ) THEN
    ALTER TABLE "public"."watch_editorial_settings"
      ADD CONSTRAINT "watch_editorial_settings_updated_by_fkey"
      FOREIGN KEY ("updated_by") REFERENCES public.auth_users(id) ON DELETE SET NULL;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'watch_editorial_settings'
      AND policyname = 'watch_editorial_settings_app_all'
  ) THEN
    CREATE POLICY "watch_editorial_settings_app_all" ON "public"."watch_editorial_settings"
      FOR ALL
      TO "okkhor_app"
      USING (true)
      WITH CHECK (true);
  END IF;
END $$;

GRANT DELETE, INSERT, SELECT, UPDATE ON TABLE "public"."watch_editorial_settings" TO "okkhor_app";

REVOKE ALL ON TABLE "public"."watch_editorial_settings" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."watch_editorial_settings" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."watch_editorial_settings" TO "service_role";
