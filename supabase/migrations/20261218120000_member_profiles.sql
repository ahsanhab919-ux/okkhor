-- Member sub-profiles and preferred device targets (mobile, desktop, web, tv).
-- Enables Netflix-style multi-profile creation during onboarding and on /account/profile,
-- bounded by the member's subscription tier.
CREATE TABLE "public"."member_profiles" (
  "id"                text                     NOT NULL,
  "user_id"           text                     NOT NULL REFERENCES "public"."auth_users"("id") ON DELETE CASCADE,
  "name"              text                     NOT NULL,
  "avatar_key"        text                     NOT NULL DEFAULT 'scholar',
  "is_kids"           boolean                  NOT NULL DEFAULT false,
  "preferred_devices" text[]                   NOT NULL DEFAULT ARRAY['web']::text[],
  "is_default"        boolean                  NOT NULL DEFAULT false,
  "created_at"        timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at"        timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "member_profiles_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."member_profiles"
  ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE "public"."member_profiles" FROM "anon", "authenticated";

CREATE INDEX member_profiles_user_created_idx
  ON public.member_profiles USING btree (user_id, created_at ASC, id ASC);

CREATE POLICY "member_profiles_app_all" ON "public"."member_profiles"
  FOR ALL
  TO "okkhor_app"
  USING (true)
  WITH CHECK (true);

GRANT DELETE, INSERT, SELECT, UPDATE ON TABLE "public"."member_profiles" TO "okkhor_app";

REVOKE ALL ON TABLE "public"."member_profiles" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."member_profiles" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."member_profiles" TO "service_role";
