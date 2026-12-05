/* eslint-disable camelcase */

// The `institutional_inquiries` table backs the public "Talk to a Strategist" lead capture on the
// marketing landing page. It follows the runbook's "add a new table" checklist
// (`docs/runbooks/database-roles-and-rls.md`): RLS enabled, a permissive `okkhor_app` policy, and
// grants scoped to the runtime role only. The email check mirrors `scholar_waitlist` so a stored
// address is always trimmed and lowercased.

exports.shorthands = undefined;

exports.up = (pgm) => {
  pgm.createTable("institutional_inquiries", {
    id: { type: "text", primaryKey: true },
    email: { type: "text", notNull: true },
    created_at: { type: "text", notNull: true },
  });

  pgm.addConstraint(
    "institutional_inquiries",
    "institutional_inquiries_email_check",
    "CHECK (length(email) <= 254 AND email = lower(btrim(email)) AND email ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$')",
  );

  pgm.sql(`
    ALTER TABLE public.institutional_inquiries ENABLE ROW LEVEL SECURITY;
    REVOKE ALL ON public.institutional_inquiries FROM PUBLIC;

    DROP POLICY IF EXISTS "institutional_inquiries_app_all" ON public.institutional_inquiries;
    CREATE POLICY "institutional_inquiries_app_all"
      ON public.institutional_inquiries
      AS PERMISSIVE FOR ALL TO okkhor_app
      USING (true) WITH CHECK (true);

    GRANT SELECT, INSERT, UPDATE, DELETE ON public.institutional_inquiries TO okkhor_app;

    DO $do$
    DECLARE browser_role text;
    BEGIN
      FOR browser_role IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated') LOOP
        EXECUTE format('REVOKE ALL ON public.institutional_inquiries FROM %I', browser_role);
      END LOOP;
    END
    $do$;
  `);
};

exports.down = (pgm) => {
  pgm.dropTable("institutional_inquiries");
};
