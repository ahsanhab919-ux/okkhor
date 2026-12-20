-- Wave 1: Okkhor Content Strategy — "One Content, Multiple Discovery Zones"
-- 100% additive migration preserving all existing Disciplines, Episodes, Content Items, and Access Rules.

-- 1. Organizations (Big Tech Companies & Universities)
CREATE TABLE IF NOT EXISTS "public"."organizations" (
  "id"              uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "slug"            text                     NOT NULL,
  "name"            text                     NOT NULL,
  "kind"            text                     NOT NULL,
  "logo_url"        text,
  "focus_summary"   text                     NOT NULL DEFAULT '',
  "disclaimer_text" text                     NOT NULL DEFAULT 'Independent research analysis of published work. No official affiliation or endorsement is implied.',
  "display_order"   integer                  NOT NULL DEFAULT 100,
  "is_active"       boolean                  NOT NULL DEFAULT true,
  "created_at"      timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at"      timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "organizations_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "organizations_slug_key" UNIQUE ("slug"),
  CONSTRAINT "organizations_kind_check" CHECK (("kind" = ANY (ARRAY['company'::text, 'university'::text])))
);

-- 2. Editorial Collections (Discovery Zones)
CREATE TABLE IF NOT EXISTS "public"."editorial_collections" (
  "id"              uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "slug"            text                     NOT NULL,
  "title_en"        text                     NOT NULL,
  "title_bn"        text                     NOT NULL,
  "subtitle_en"     text                     NOT NULL DEFAULT '',
  "subtitle_bn"     text                     NOT NULL DEFAULT '',
  "badge_label"     text,
  "display_order"   integer                  NOT NULL DEFAULT 100,
  "is_visible"      boolean                  NOT NULL DEFAULT true,
  "auto_hide_empty" boolean                  NOT NULL DEFAULT true,
  "created_at"      timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at"      timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "editorial_collections_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "editorial_collections_slug_key" UNIQUE ("slug")
);

-- 3. Series & Seasons (Okkhor Originals & Learning Series)
CREATE TABLE IF NOT EXISTS "public"."series" (
  "id"              uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "slug"            text                     NOT NULL,
  "title_en"        text                     NOT NULL,
  "title_bn"        text                     NOT NULL,
  "description_en"  text                     NOT NULL DEFAULT '',
  "description_bn"  text                     NOT NULL DEFAULT '',
  "collection_slug" text,
  "discipline"      text,
  "cover_url"       text,
  "is_original"     boolean                  NOT NULL DEFAULT false,
  "is_exclusive"    boolean                  NOT NULL DEFAULT false,
  "status"          text                     NOT NULL DEFAULT 'published'::text,
  "display_order"   integer                  NOT NULL DEFAULT 100,
  "created_at"      timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at"      timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "series_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "series_slug_key" UNIQUE ("slug"),
  CONSTRAINT "series_status_check" CHECK (("status" = ANY (ARRAY['draft'::text, 'published'::text, 'archived'::text])))
);

CREATE TABLE IF NOT EXISTS "public"."seasons" (
  "id"            uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "series_id"     uuid                     NOT NULL,
  "season_number" integer                  NOT NULL,
  "title_en"      text                     NOT NULL,
  "title_bn"      text                     NOT NULL DEFAULT '',
  "created_at"    timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at"    timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "seasons_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "seasons_series_season_key" UNIQUE ("series_id", "season_number"),
  CONSTRAINT "seasons_season_number_check" CHECK (("season_number" > 0)),
  CONSTRAINT "seasons_series_id_fkey" FOREIGN KEY ("series_id") REFERENCES "public"."series"("id") ON DELETE CASCADE
);

-- 4. Scholar Personas (Human Researchers & Explicitly Labeled AI Scholars)
CREATE TABLE IF NOT EXISTS "public"."scholar_personas" (
  "id"            uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "slug"          text                     NOT NULL,
  "name"          text                     NOT NULL,
  "role_title"    text                     NOT NULL DEFAULT '',
  "identity_type" text                     NOT NULL DEFAULT 'human'::text,
  "avatar_url"    text,
  "bio_en"        text                     NOT NULL DEFAULT '',
  "bio_bn"        text                     NOT NULL DEFAULT '',
  "is_spotlight"  boolean                  NOT NULL DEFAULT false,
  "display_order" integer                  NOT NULL DEFAULT 100,
  "created_at"    timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at"    timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "scholar_personas_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "scholar_personas_slug_key" UNIQUE ("slug"),
  CONSTRAINT "scholar_personas_identity_type_check" CHECK (("identity_type" = ANY (ARRAY['human'::text, 'ai_virtual'::text])))
);

-- 5. Watch Page Sections (Admin-Controlled Ordering & Visibility)
CREATE TABLE IF NOT EXISTS "public"."watch_sections" (
  "section_key"     text                     NOT NULL,
  "label_en"        text                     NOT NULL,
  "label_bn"        text                     NOT NULL,
  "display_order"   integer                  NOT NULL,
  "is_enabled"      boolean                  NOT NULL DEFAULT true,
  "auto_hide_empty" boolean                  NOT NULL DEFAULT true,
  "updated_at"      timestamp with time zone NOT NULL DEFAULT now(),
  "updated_by"      text,
  CONSTRAINT "watch_sections_pkey" PRIMARY KEY ("section_key")
);

-- 6. Orthogonal Discovery Columns on Existing `episodes` & `content_items`
ALTER TABLE "public"."episodes"
  ADD COLUMN IF NOT EXISTS "is_original"        boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "is_exclusive"       boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "exclusive_until"    timestamp with time zone,
  ADD COLUMN IF NOT EXISTS "series_id"          uuid,
  ADD COLUMN IF NOT EXISTS "season_id"          uuid,
  ADD COLUMN IF NOT EXISTS "episode_number"     integer,
  ADD COLUMN IF NOT EXISTS "scholar_persona_id" uuid;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'episodes_series_id_fkey') THEN
    ALTER TABLE "public"."episodes"
      ADD CONSTRAINT "episodes_series_id_fkey"
      FOREIGN KEY ("series_id") REFERENCES "public"."series"("id") ON DELETE SET NULL;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'episodes_season_id_fkey') THEN
    ALTER TABLE "public"."episodes"
      ADD CONSTRAINT "episodes_season_id_fkey"
      FOREIGN KEY ("season_id") REFERENCES "public"."seasons"("id") ON DELETE SET NULL;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'episodes_scholar_persona_id_fkey') THEN
    ALTER TABLE "public"."episodes"
      ADD CONSTRAINT "episodes_scholar_persona_id_fkey"
      FOREIGN KEY ("scholar_persona_id") REFERENCES "public"."scholar_personas"("id") ON DELETE SET NULL;
  END IF;
END $$;

ALTER TABLE "public"."content_items"
  ADD COLUMN IF NOT EXISTS "source_verified_at" timestamp with time zone,
  ADD COLUMN IF NOT EXISTS "source_verified_by" text;

-- 7. Many-to-Many Junction Tables ("One Content, Multiple Discovery Zones")
CREATE TABLE IF NOT EXISTS "public"."episode_collections" (
  "episode_id"    uuid    NOT NULL,
  "collection_id" uuid    NOT NULL,
  "sort_order"    integer NOT NULL DEFAULT 100,
  "assigned_at"   timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "episode_collections_pkey" PRIMARY KEY ("episode_id", "collection_id"),
  CONSTRAINT "episode_collections_episode_id_fkey" FOREIGN KEY ("episode_id") REFERENCES "public"."episodes"("id") ON DELETE CASCADE,
  CONSTRAINT "episode_collections_collection_id_fkey" FOREIGN KEY ("collection_id") REFERENCES "public"."editorial_collections"("id") ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS "public"."episode_organizations" (
  "episode_id"      uuid NOT NULL,
  "organization_id" uuid NOT NULL,
  "assigned_at"     timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "episode_organizations_pkey" PRIMARY KEY ("episode_id", "organization_id"),
  CONSTRAINT "episode_organizations_episode_id_fkey" FOREIGN KEY ("episode_id") REFERENCES "public"."episodes"("id") ON DELETE CASCADE,
  CONSTRAINT "episode_organizations_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS "public"."episode_disciplines" (
  "episode_id"      uuid NOT NULL,
  "discipline_slug" text NOT NULL,
  "assigned_at"     timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "episode_disciplines_pkey" PRIMARY KEY ("episode_id", "discipline_slug"),
  CONSTRAINT "episode_disciplines_episode_id_fkey" FOREIGN KEY ("episode_id") REFERENCES "public"."episodes"("id") ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS "episodes_series_season_order_idx"
  ON "public"."episodes" USING btree ("series_id", "season_id", "episode_number");
CREATE INDEX IF NOT EXISTS "episode_collections_collection_idx"
  ON "public"."episode_collections" USING btree ("collection_id", "sort_order");
CREATE INDEX IF NOT EXISTS "episode_organizations_org_idx"
  ON "public"."episode_organizations" USING btree ("organization_id");
CREATE INDEX IF NOT EXISTS "episode_disciplines_slug_idx"
  ON "public"."episode_disciplines" USING btree ("discipline_slug");

-- 8. Row-Level Security & Role Grants (matching okkhor_app standard)
DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'organizations',
    'editorial_collections',
    'series',
    'seasons',
    'scholar_personas',
    'watch_sections',
    'episode_collections',
    'episode_organizations',
    'episode_disciplines'
  ]
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM anon, authenticated', tbl);

    IF NOT EXISTS (
      SELECT 1 FROM pg_policies
      WHERE schemaname = 'public' AND tablename = tbl AND policyname = tbl || '_app_all'
    ) THEN
      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR ALL TO okkhor_app USING (true) WITH CHECK (true)',
        tbl || '_app_all',
        tbl
      );
    END IF;

    EXECUTE format('GRANT DELETE, INSERT, SELECT, UPDATE ON TABLE public.%I TO okkhor_app', tbl);
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM postgres', tbl);
    EXECUTE format('GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.%I TO postgres', tbl);
    EXECUTE format('GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.%I TO service_role', tbl);
  END LOOP;
END $$;

-- 9. Idempotent Reference Seeds (8 Big Tech Companies, 8 Universities, 9 Collections, 15 Watch Sections)
INSERT INTO "public"."organizations" ("slug", "name", "kind", "focus_summary", "display_order") VALUES
  ('google',    'Google',    'company', 'AI, Transformer, Distributed Systems', 10),
  ('nvidia',    'NVIDIA',    'company', 'GPU, CUDA, Robotics, AI Computing', 20),
  ('deepseek',  'DeepSeek',  'company', 'LLMs, Reasoning, Model Optimization', 30),
  ('microsoft', 'Microsoft', 'company', 'Cloud, AI, Enterprise Technology', 40),
  ('meta',      'Meta',      'company', 'Open-source AI, Computer Vision', 50),
  ('openai',    'OpenAI',    'company', 'Language Models, Reasoning, AI Agents', 60),
  ('netflix',   'Netflix',   'company', 'Streaming, CDN, System Design', 70),
  ('amazon',    'Amazon',    'company', 'Cloud Computing, Distributed Systems', 80),
  ('mit',                 'MIT',                 'university', 'Robotics, Engineering, AI', 110),
  ('oxford',              'Oxford',              'university', 'History, Medicine, Philosophy', 120),
  ('cambridge',           'Cambridge',           'university', 'Physics, Mathematics, Genetics', 130),
  ('stanford',            'Stanford',            'university', 'AI, Computer Science, Innovation', 140),
  ('harvard',             'Harvard',             'university', 'Medicine, Economics, Neuroscience', 150),
  ('eth-zurich',          'ETH Zürich',          'university', 'Robotics, Engineering, Computing', 160),
  ('buet',                'BUET',                'university', 'Engineering, Technology', 170),
  ('university-of-dhaka', 'University of Dhaka', 'university', 'Science, History, Social Research', 180)
ON CONFLICT ("slug") DO NOTHING;

INSERT INTO "public"."editorial_collections" ("slug", "title_en", "title_bn", "subtitle_en", "subtitle_bn", "badge_label", "display_order", "is_visible", "auto_hide_empty") VALUES
  ('okkhor-originals',    'Okkhor Originals',    'অক্ষর অরিজিনালস',          'Original research series produced by Okkhor Studio', 'অক্ষরের নিজস্ব গবেষণা ও প্রযোজনা', 'Original', 50, true, true),
  ('okkhor-exclusives',   'Okkhor Exclusives',   'অক্ষর এক্সক্লুসিভস',        'Verified first-release interviews, documentaries & masterclasses', 'একচ্ছত্র প্রকাশনা ও বিশেষজ্ঞ মাস্টারক্লাস', 'Exclusive', 60, true, true),
  ('inside-big-tech',     'Inside Big Tech',     'ইনসাইড বিগ টেক',          'Engineering papers & architectures from leading tech labs', 'বিশ্বের শীর্ষ প্রযুক্তি প্রতিষ্ঠানের গবেষণা', 'Big Tech', 70, true, true),
  ('university-research', 'University Research', 'বিশ্ববিদ্যালয়ের গবেষণা',   'Peer-reviewed breakthroughs from leading universities', 'বিশ্ববিদ্যালয়ের যাচাইকৃত গবেষণাপত্র', 'University', 80, true, true),
  ('forgotten-gems',      'Forgotten Gems',      'হারিয়ে যাওয়া রত্ন',       'Landmark papers that reshaped science and civilization', 'পৃথিবী বদলে দেওয়া যুগান্তকারী গবেষণাপত্র', 'Classic', 90, true, true),
  ('learning-series',     'Learning Series',     'লার্নিং সিরিজ',            'Structured multi-episode deep dives from fundamentals to mastery', 'ধারাবাহিক এপিসোডে ধাপে ধাপে জ্ঞান অর্জন', 'Series', 100, true, true),
  ('research-radar',      'Research Radar',      'রিসার্চ রাডার',            'Short verified briefings on new papers & breakthroughs', 'সাম্প্রতিক গবেষণার সংক্ষিপ্ত যাচাইকৃত ব্যাখ্যা', 'Radar', 110, true, true),
  ('career-micro-skills', 'Career & Micro Skills','ক্যারিয়ার ও মাইক্রো স্কিল','Applied research translated into practical career skills', 'গবেষণার জ্ঞানকে বাস্তব দক্ষতায় রূপান্তর', 'Skill', 120, true, true),
  ('scholar-spotlight',   'Scholar Spotlight',   'স্কলার স্পটলাইট',          'Human researchers and transparent AI Scholars guiding deep study', 'গবেষক ও ভার্চুয়াল এআই স্কলারদের বিশেষ কনটেন্ট', 'Spotlight', 130, true, true)
ON CONFLICT ("slug") DO NOTHING;

INSERT INTO "public"."watch_sections" ("section_key", "label_en", "label_bn", "display_order", "is_enabled", "auto_hide_empty") VALUES
  ('hero',                'Featured / Spotlight',  'ফিচার্ড স্পটলাইট',        10, true, false),
  ('continue-watching',   'Continue Watching',     'দেখা চালিয়ে যান',         20, true, true),
  ('trending-now',        'Trending Now',          'এখন জনপ্রিয়',            30, true, true),
  ('new-releases',        'New Releases',          'নতুন প্রকাশনা',           40, true, true),
  ('okkhor-originals',    'Okkhor Originals',      'অক্ষর অরিজিনালস',         50, true, true),
  ('okkhor-exclusives',   'Okkhor Exclusives',     'অক্ষর এক্সক্লুসিভস',       60, true, true),
  ('inside-big-tech',     'Inside Big Tech',       'ইনসাইড বিগ টেক',         70, true, true),
  ('university-research', 'University Research',   'বিশ্ববিদ্যালয়ের গবেষণা',  80, true, true),
  ('forgotten-gems',      'Forgotten Gems',        'হারিয়ে যাওয়া রত্ন',      90, true, true),
  ('learning-series',     'Learning Series',       'লার্নিং সিরিজ',           100, true, true),
  ('research-radar',      'Research Radar',        'রিসার্চ রাডার',           110, true, true),
  ('career-micro-skills', 'Career & Micro Skills', 'ক্যারিয়ার ও মাইক্রো স্কিল', 120, true, true),
  ('scholar-spotlight',   'Scholar Spotlight',     'স্কলার স্পটলাইট',         130, true, true),
  ('free-to-watch',       'Free to Watch',         'বিনামূল্যে দেখুন',         140, true, true),
  ('discipline-rails',    'Discipline Rails',      'বিষয়ভিত্তিক আর্কাইভ',     150, true, true)
ON CONFLICT ("section_key") DO NOTHING;
