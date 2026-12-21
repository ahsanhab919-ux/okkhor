-- Grant the least-privilege application role access to `episode_reference_assets` (matching baseline RLS pattern).
DO $grant_ref_assets$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'okkhor_app') THEN
    EXECUTE 'GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "public"."episode_reference_assets" TO "okkhor_app"';
    IF NOT EXISTS (
      SELECT 1 FROM pg_policies
      WHERE schemaname = 'public'
        AND tablename = 'episode_reference_assets'
        AND policyname = 'episode_reference_assets_okkhor_app_all'
    ) THEN
      EXECUTE 'CREATE POLICY "episode_reference_assets_okkhor_app_all" ON "public"."episode_reference_assets" FOR ALL TO "okkhor_app" USING (true) WITH CHECK (true)';
    END IF;
  END IF;
END
$grant_ref_assets$;
