/* eslint-disable camelcase */

// SP2 sub-phase 2b (finding L10, email half): the account becomes email-first. `auth_users.email`
// becomes the required, unique identifier; `phone_number` becomes an optional, partially-indexed
// contact; both gain a verification timestamp. Password resets fold into one generalized
// `auth_verification_codes` table, replacing the now-retired `auth_password_resets`.

exports.shorthands = undefined;

exports.up = (pgm) => {
  // 1. Verification timestamps.
  pgm.addColumn("auth_users", {
    email_verified_at: { type: "text" },
    phone_verified_at: { type: "text" },
  });

  // 2. Backfill a stable placeholder for any row that predates the email column, then make email
  //    the required, unique identifier.
  pgm.sql(`
    UPDATE public."auth_users"
    SET email = 'legacy+' || id || '@migrated.okkhor.local'
    WHERE email IS NULL OR btrim(email) = '';
  `);
  pgm.sql(`ALTER TABLE public."auth_users" ALTER COLUMN email SET NOT NULL;`);
  pgm.sql(`ALTER TABLE public."auth_users" ADD CONSTRAINT "auth_users_email_key" UNIQUE (email);`);

  // 3. phone_number becomes optional, keeping uniqueness for the rows that set it. Postgres treats
  //    NULLs as distinct, so a partial unique index is the correct shape.
  pgm.sql(`ALTER TABLE public."auth_users" ALTER COLUMN phone_number DROP NOT NULL;`);
  pgm.sql(`ALTER TABLE public."auth_users" DROP CONSTRAINT IF EXISTS "auth_users_phone_number_key";`);
  pgm.sql(`
    CREATE UNIQUE INDEX "auth_users_phone_number_key"
      ON public."auth_users" ("phone_number")
      WHERE "phone_number" IS NOT NULL;
  `);

  // 4. Grandfather the pre-2b accounts: an address that already existed is considered proven.
  //    `auth_users.created_at` is `timestamptz` (20261203180000_normalize_timestamp_columns), while
  //    `email_verified_at` is an ISO-8601 text column, so the source is formatted to text first.
  pgm.sql(`
    UPDATE public."auth_users"
    SET email_verified_at = COALESCE(
      email_verified_at,
      to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
    )
    WHERE email_verified_at IS NULL;
  `);

  // 5. The generalized verification-code store.
  pgm.createTable("auth_verification_codes", {
    id: { type: "text", primaryKey: true },
    user_id: {
      type: "text",
      notNull: true,
      references: "auth_users(id)",
      onDelete: "CASCADE",
    },
    purpose: { type: "text", notNull: true },
    destination: { type: "text", notNull: true },
    code_hash: { type: "text", notNull: true },
    created_at: { type: "text", notNull: true },
    expires_at: { type: "text", notNull: true },
    used_at: { type: "text" },
  });

  pgm.createIndex("auth_verification_codes", ["user_id", "purpose"], {
    name: "auth_verification_codes_user_purpose_idx",
  });
  pgm.createIndex("auth_verification_codes", "code_hash", {
    name: "auth_verification_codes_code_hash_idx",
  });

  pgm.sql(`DROP TABLE IF EXISTS public."auth_password_resets";`);

  // 6. Least-privilege + RLS housekeeping for the new table, mirroring 20261203140000 /
  //    20261203160000 / 20261203170000 / 20261203230000.
  pgm.sql(`
    DO $$
    BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'okkhor_app') THEN
        CREATE ROLE okkhor_app LOGIN NOBYPASSRLS;
      END IF;
    END $$;
  `);
  pgm.sql(`GRANT SELECT, INSERT, UPDATE, DELETE ON public."auth_verification_codes" TO okkhor_app;`);
  pgm.sql(`ALTER TABLE public."auth_verification_codes" ENABLE ROW LEVEL SECURITY;`);
  pgm.sql(`
    CREATE POLICY "auth_verification_codes_app_all"
      ON public."auth_verification_codes"
      AS PERMISSIVE FOR ALL TO okkhor_app
      USING (true) WITH CHECK (true);
  `);
};

exports.down = (pgm) => {
  // Reverse the verification-code surface.
  pgm.sql(`DROP POLICY IF EXISTS "auth_verification_codes_app_all" ON public."auth_verification_codes";`);
  pgm.sql(`DROP INDEX IF EXISTS public."auth_verification_codes_code_hash_idx";`);
  pgm.sql(`DROP INDEX IF EXISTS public."auth_verification_codes_user_purpose_idx";`);
  pgm.dropTable("auth_verification_codes");

  // Restore the retired password-reset table (structure only; its data is unrecoverable).
  pgm.createTable("auth_password_resets", {
    id: { type: "text", primaryKey: true },
    user_id: {
      type: "text",
      notNull: true,
      references: "auth_users(id)",
      onDelete: "CASCADE",
    },
    token_hash: { type: "text", notNull: true, unique: true },
    created_at: { type: "text", notNull: true },
    expires_at: { type: "text", notNull: true },
    used_at: { type: "text" },
  });
  pgm.sql(`ALTER TABLE public."auth_password_resets" ENABLE ROW LEVEL SECURITY;`);
  pgm.sql(`GRANT SELECT, INSERT, UPDATE, DELETE ON public."auth_password_resets" TO okkhor_app;`);
  pgm.sql(`
    CREATE POLICY "auth_password_resets_app_all"
      ON public."auth_password_resets"
      AS PERMISSIVE FOR ALL TO okkhor_app
      USING (true) WITH CHECK (true);
  `);

  // Restore the phone NOT NULL + full unique constraint and drop the email requirement.
  pgm.sql(`DROP INDEX IF EXISTS public."auth_users_phone_number_key";`);
  pgm.sql(`UPDATE public."auth_users" SET phone_number = '+8801000' || substr(md5(id), 1, 8) WHERE phone_number IS NULL;`);
  pgm.sql(`ALTER TABLE public."auth_users" ADD CONSTRAINT "auth_users_phone_number_key" UNIQUE ("phone_number");`);
  pgm.sql(`ALTER TABLE public."auth_users" ALTER COLUMN phone_number SET NOT NULL;`);
  pgm.sql(`ALTER TABLE public."auth_users" DROP CONSTRAINT IF EXISTS "auth_users_email_key";`);
  pgm.sql(`ALTER TABLE public."auth_users" ALTER COLUMN email DROP NOT NULL;`);
  pgm.dropColumn("auth_users", ["email_verified_at", "phone_verified_at"]);
};
