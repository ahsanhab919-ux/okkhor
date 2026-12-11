-- Okkhor baseline schema (single source of truth for the database).
--
-- Captured from the local Supabase stack with `supabase db pull`; node-pg-migrate (and its
-- `public.schema_migrations` ledger) is retired in favour of the Supabase CLI, whose history lives
-- in `supabase_migrations.schema_migrations`.
--
-- Portability note: this migration is authored against a Supabase-shaped PostgreSQL — the local
-- Supabase stack, QA, and Prod — where the Data API roles `anon`/`authenticated`/`service_role` and
-- the owner role `postgres` already exist and `pg_cron` is installed. CI and the self-hosted
-- compose stack run a vanilla `postgres:17-alpine` that has none of these, so the roles are created
-- when missing (below) and the extension and its jobs are guarded. Existing roles are left as-is.

SET local check_function_bodies = off;

DO $portability$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    EXECUTE 'CREATE ROLE "anon" NOLOGIN NOINHERIT';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    EXECUTE 'CREATE ROLE "authenticated" NOLOGIN NOINHERIT';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    EXECUTE 'CREATE ROLE "service_role" NOLOGIN NOINHERIT BYPASSRLS';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'postgres') THEN
    EXECUTE 'CREATE ROLE "postgres" NOLOGIN NOINHERIT';
  END IF;
END
$portability$;

ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" REVOKE ALL ON SEQUENCES FROM "anon";

ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" REVOKE ALL ON SEQUENCES FROM "authenticated";

ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" REVOKE ALL ON SEQUENCES FROM "service_role";

ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" REVOKE ALL ON TABLES FROM "anon";

ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" REVOKE ALL ON TABLES FROM "authenticated";

ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" REVOKE ALL ON TABLES FROM "service_role";

REVOKE ALL ON SCHEMA "public" FROM "anon";

REVOKE ALL ON SCHEMA "public" FROM "authenticated";

DO $okkhor_app$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'okkhor_app') THEN
    EXECUTE 'CREATE ROLE "okkhor_app" WITH NOSUPERUSER INHERIT NOCREATEROLE NOCREATEDB LOGIN NOREPLICATION NOBYPASSRLS';
  END IF;
END
$okkhor_app$;

ALTER ROLE "okkhor_app" SET "idle_in_transaction_session_timeout" TO '15s';

ALTER ROLE "okkhor_app" SET "statement_timeout" TO '15s';

DO $pg_cron$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_available_extensions WHERE name = 'pg_cron') THEN
    EXECUTE 'CREATE EXTENSION IF NOT EXISTS "pg_cron"';
  END IF;
END
$pg_cron$;

CREATE SEQUENCE "public"."maintenance_reports_id_seq" AS bigint INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1 NO CYCLE;

REVOKE ALL ON SEQUENCE "public"."maintenance_reports_id_seq" FROM "anon", "authenticated";

CREATE TABLE "public"."admin_tasks" (
  "id"            text                     NOT NULL,
  "title"         text                     NOT NULL,
  "description"   text                     NOT NULL DEFAULT ''::text,
  "assignee_id"   text,
  "assignee_name" text                     NOT NULL DEFAULT 'Unassigned'::text,
  "priority"      text                     NOT NULL DEFAULT 'medium'::text,
  "status"        text                     NOT NULL DEFAULT 'todo'::text,
  "category"      text                     NOT NULL DEFAULT 'operations'::text,
  "due_at"        timestamp with time zone,
  "created_by"    text                     NOT NULL,
  "created_at"    timestamp with time zone NOT NULL,
  "updated_at"    timestamp with time zone NOT NULL,
  CONSTRAINT "admin_tasks_pkey" PRIMARY KEY (id),
  CONSTRAINT "admin_tasks_priority_check" CHECK ((priority = ANY (ARRAY['low'::text, 'medium'::text, 'high'::text, 'urgent'::text]))),
  CONSTRAINT "admin_tasks_status_check" CHECK ((status = ANY (ARRAY['todo'::text, 'in_progress'::text, 'blocked'::text, 'done'::text])))
);

ALTER TABLE "public"."admin_tasks"
  ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE "public"."admin_tasks" FROM "anon", "authenticated";

CREATE TABLE "public"."analytics_events" (
  "id"          text                     NOT NULL,
  "name"        text                     NOT NULL,
  "user_id"     text,
  "episode_id"  text,
  "session_id"  text                     NOT NULL,
  "properties"  jsonb                    NOT NULL DEFAULT '{}'::jsonb,
  "occurred_at" timestamp with time zone NOT NULL,
  CONSTRAINT "analytics_events_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."analytics_events"
  ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE "public"."analytics_events" FROM "anon", "authenticated";

CREATE TABLE "public"."announcements" (
  "id"         text                     NOT NULL,
  "title"      text                     NOT NULL,
  "body"       text                     NOT NULL,
  "segment"    text                     NOT NULL,
  "channel"    text                     NOT NULL,
  "status"     text                     NOT NULL,
  "created_by" text                     NOT NULL,
  "created_at" timestamp with time zone NOT NULL,
  "updated_at" timestamp with time zone NOT NULL,
  CONSTRAINT "announcements_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."announcements"
  ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE "public"."announcements" FROM "anon", "authenticated";

CREATE TABLE "public"."auth_admin_audit" (
  "id"         text                     NOT NULL,
  "user_id"    text,
  "event"      text                     NOT NULL,
  "ip"         text,
  "user_agent" text,
  "metadata"   jsonb                    NOT NULL DEFAULT '{}'::jsonb,
  "created_at" timestamp with time zone NOT NULL,
  CONSTRAINT "auth_admin_audit_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."auth_admin_audit"
  ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE "public"."auth_admin_audit" FROM "anon", "authenticated";

CREATE TABLE "public"."auth_devices" (
  "id"            text                     NOT NULL,
  "user_id"       text                     NOT NULL,
  "device_hash"   text                     NOT NULL,
  "created_at"    timestamp with time zone NOT NULL,
  "last_seen_at"  timestamp with time zone NOT NULL,
  "device_type"   text                     NOT NULL DEFAULT 'other'::text,
  "device_name"   text,
  "user_agent"    text,
  "first_seen_at" timestamp with time zone,
  "last_ip"       text,
  CONSTRAINT "auth_devices_pkey" PRIMARY KEY (id),
  CONSTRAINT "auth_devices_user_id_device_hash_key" UNIQUE (user_id, device_hash)
);

ALTER TABLE "public"."auth_devices"
  ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE "public"."auth_devices" FROM "anon", "authenticated";

CREATE TABLE "public"."auth_recovery_codes" (
  "id"         text                     NOT NULL,
  "user_id"    text                     NOT NULL,
  "code_hash"  text                     NOT NULL,
  "used_at"    timestamp with time zone,
  "created_at" timestamp with time zone NOT NULL,
  CONSTRAINT "auth_recovery_codes_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."auth_recovery_codes"
  ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE "public"."auth_recovery_codes" FROM "anon", "authenticated";

CREATE TABLE "public"."auth_sessions" (
  "id"                 text                     NOT NULL,
  "user_id"            text                     NOT NULL,
  "refresh_token_hash" text                     NOT NULL,
  "created_at"         timestamp with time zone NOT NULL,
  "expires_at"         timestamp with time zone NOT NULL,
  "revoked_at"         timestamp with time zone,
  "family_id"          text                     NOT NULL,
  "parent_session_id"  text,
  "rotated_at"         timestamp with time zone,
  "last_seen_at"       timestamp with time zone NOT NULL,
  "revoke_reason"      text,
  "device_id"          text,
  CONSTRAINT "auth_sessions_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."auth_sessions"
  ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE "public"."auth_sessions" FROM "anon", "authenticated";

CREATE TABLE "public"."auth_totp_credentials" (
  "user_id"           text                     NOT NULL,
  "secret_ciphertext" text                     NOT NULL,
  "confirmed_at"      timestamp with time zone,
  "last_used_step"    bigint,
  "created_at"        timestamp with time zone NOT NULL,
  "updated_at"        timestamp with time zone NOT NULL,
  CONSTRAINT "auth_totp_credentials_pkey" PRIMARY KEY (user_id)
);

ALTER TABLE "public"."auth_totp_credentials"
  ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE "public"."auth_totp_credentials" FROM "anon", "authenticated";

CREATE TABLE "public"."auth_users" (
  "id"                  text                     NOT NULL,
  "phone_number"        text,
  "display_name"        text                     NOT NULL,
  "locale"              text                     NOT NULL,
  "roles"               jsonb                    NOT NULL,
  "created_at"          timestamp with time zone NOT NULL,
  "updated_at"          timestamp with time zone NOT NULL,
  "last_login_at"       timestamp with time zone,
  "password_updated_at" timestamp with time zone NOT NULL,
  "password_hash"       text                     NOT NULL,
  "email"               text                     NOT NULL,
  "email_verified_at"   timestamp with time zone,
  "phone_verified_at"   timestamp with time zone,
  "bio"                 text,
  CONSTRAINT "auth_users_email_key" UNIQUE (email),
  CONSTRAINT "auth_users_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."auth_users"
  ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE "public"."auth_users" FROM "anon", "authenticated";

CREATE TABLE "public"."auth_verification_codes" (
  "id"          text                     NOT NULL,
  "user_id"     text                     NOT NULL,
  "purpose"     text                     NOT NULL,
  "destination" text                     NOT NULL,
  "code_hash"   text                     NOT NULL,
  "created_at"  timestamp with time zone NOT NULL,
  "expires_at"  timestamp with time zone NOT NULL,
  "used_at"     timestamp with time zone,
  CONSTRAINT "auth_verification_codes_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."auth_verification_codes"
  ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE "public"."auth_verification_codes" FROM "anon", "authenticated";

CREATE TABLE "public"."community_replies" (
  "id"               text                     NOT NULL,
  "thread_id"        text                     NOT NULL,
  "author_id"        text                     NOT NULL,
  "body"             text                     NOT NULL,
  "created_at"       timestamp with time zone NOT NULL,
  "moderation_state" text                     NOT NULL DEFAULT 'visible'::text,
  "moderated_by"     text,
  "moderated_at"     timestamp with time zone,
  "moderation_note"  text,
  CONSTRAINT "community_replies_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."community_replies"
  ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE "public"."community_replies" FROM "anon", "authenticated";

CREATE TABLE "public"."community_reports" (
  "id"              text                     NOT NULL,
  "reporter_id"     text                     NOT NULL,
  "target_type"     text                     NOT NULL,
  "target_id"       text                     NOT NULL,
  "reason"          text                     NOT NULL,
  "detail"          text,
  "status"          text                     NOT NULL DEFAULT 'open'::text,
  "created_at"      timestamp with time zone NOT NULL,
  "resolved_by"     text,
  "resolved_at"     timestamp with time zone,
  "resolution_note" text,
  CONSTRAINT "community_reports_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."community_reports"
  ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE "public"."community_reports" FROM "anon", "authenticated";

CREATE TABLE "public"."community_thread_saves" (
  "thread_id" text                     NOT NULL,
  "user_id"   text                     NOT NULL,
  "saved_at"  timestamp with time zone NOT NULL,
  CONSTRAINT "community_thread_saves_pkey" PRIMARY KEY (thread_id, user_id)
);

ALTER TABLE "public"."community_thread_saves"
  ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE "public"."community_thread_saves" FROM "anon", "authenticated";

CREATE TABLE "public"."community_thread_votes" (
  "thread_id"  text                     NOT NULL,
  "voter_id"   text                     NOT NULL,
  "value"      integer                  NOT NULL,
  "created_at" timestamp with time zone NOT NULL,
  "updated_at" timestamp with time zone NOT NULL,
  CONSTRAINT "community_thread_votes_pkey" PRIMARY KEY (thread_id, voter_id)
);

ALTER TABLE "public"."community_thread_votes"
  ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE "public"."community_thread_votes" FROM "anon", "authenticated";

CREATE TABLE "public"."community_threads" (
  "id"               text                     NOT NULL,
  "author_id"        text                     NOT NULL,
  "title"            text                     NOT NULL,
  "body"             text                     NOT NULL,
  "category"         text                     NOT NULL DEFAULT 'General'::text,
  "created_at"       timestamp with time zone NOT NULL,
  "updated_at"       timestamp with time zone NOT NULL,
  "moderation_state" text                     NOT NULL DEFAULT 'visible'::text,
  "locked"           boolean                  NOT NULL DEFAULT false,
  "moderated_by"     text,
  "moderated_at"     timestamp with time zone,
  "moderation_note"  text,
  CONSTRAINT "community_threads_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."community_threads"
  ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE "public"."community_threads" FROM "anon", "authenticated";

CREATE TABLE "public"."content_items" (
  "id"                               text                     NOT NULL,
  "title"                            text                     NOT NULL,
  "abstract"                         text                     NOT NULL,
  "summary_bn"                       text                     NOT NULL,
  "source_language"                  text                     NOT NULL DEFAULT 'en'::text,
  "tags"                             jsonb                    NOT NULL DEFAULT '[]'::jsonb,
  "status"                           text                     NOT NULL DEFAULT 'draft'::text,
  "source_url"                       text,
  "published_at"                     timestamp with time zone,
  "created_at"                       timestamp with time zone NOT NULL,
  "updated_at"                       timestamp with time zone NOT NULL,
  "author_id"                        text,
  "updated_by"                       text,
  "review_note"                      text,
  "reviewed_by"                      text,
  "submitted_at"                     timestamp with time zone,
  "reviewed_at"                      timestamp with time zone,
  "paper_doi"                        text,
  "paper_authors"                    text[]                   NOT NULL DEFAULT '{}'::text[],
  "paper_venue"                      text,
  "paper_year"                       smallint,
  "paper_publication_status"         text,
  "paper_pdf_asset_id"               text,
  "paper_pdf_redistribution_allowed" boolean                  NOT NULL DEFAULT false,
  "notes_en"                         text,
  "notes_bn"                         text,
  CONSTRAINT "content_items_paper_pdf_rights_check" CHECK (((paper_pdf_asset_id IS NULL) OR paper_pdf_redistribution_allowed)),
  CONSTRAINT "content_items_paper_year_check" CHECK (((paper_year >= 1) AND (paper_year <= 9999))),
  CONSTRAINT "content_items_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."content_items"
  ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE "public"."content_items" FROM "anon", "authenticated";

CREATE TABLE "public"."curriculum_units" (
  "id"          text                     NOT NULL,
  "title"       text                     NOT NULL,
  "class_level" text                     NOT NULL,
  "subject"     text                     NOT NULL,
  "summary"     text,
  "status"      text                     NOT NULL,
  "created_by"  text                     NOT NULL,
  "created_at"  timestamp with time zone NOT NULL,
  "updated_at"  timestamp with time zone NOT NULL,
  CONSTRAINT "curriculum_units_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."curriculum_units"
  ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE "public"."curriculum_units" FROM "anon", "authenticated";

CREATE TABLE "public"."episode_caption_tracks" (
  "episode_id"         uuid NOT NULL,
  "language"           text NOT NULL,
  "asset_id"           text,
  "provider_reference" text,
  CONSTRAINT "episode_caption_tracks_check" CHECK (((asset_id IS NOT NULL) <> (provider_reference IS NOT NULL))),
  CONSTRAINT "episode_caption_tracks_language_check" CHECK ((language = ANY (ARRAY['bn'::text, 'en'::text]))),
  CONSTRAINT "episode_caption_tracks_pkey" PRIMARY KEY (episode_id, LANGUAGE),
  CONSTRAINT "episode_caption_tracks_provider_reference_check" CHECK ((btrim(provider_reference) <> ''::text))
);

ALTER TABLE "public"."episode_caption_tracks"
  ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE "public"."episode_caption_tracks" FROM "anon", "authenticated";

CREATE TABLE "public"."episode_publishers" (
  "user_id"    text                     NOT NULL,
  "granted_by" text                     NOT NULL,
  "granted_at" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "episode_publishers_pkey" PRIMARY KEY (user_id)
);

ALTER TABLE "public"."episode_publishers"
  ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE "public"."episode_publishers" FROM "anon", "authenticated";

CREATE TABLE "public"."episodes" (
  "id"                 uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "research_item_id"   text                     NOT NULL,
  "title"              text                     NOT NULL,
  "narration_language" text                     NOT NULL,
  "video_provider"     text,
  "video_reference"    text,
  "duration_seconds"   integer,
  "access_level"       text                     NOT NULL DEFAULT 'free'::text,
  "status"             text                     NOT NULL DEFAULT 'draft'::text,
  "approved_by"        text,
  "published_at"       timestamp with time zone,
  "created_at"         timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at"         timestamp with time zone NOT NULL DEFAULT now(),
  "discipline"         text,
  "notes_en"           text,
  "notes_bn"           text,
  "editorial_brief"    text,
  "cover_asset_id"     text,
  "reviewed_at"        timestamp with time zone,
  "review_note"        text,
  "description"        text,
  "tags"               text[]                   NOT NULL DEFAULT '{}'::text[],
  CONSTRAINT "episodes_access_level_check" CHECK ((access_level = ANY (ARRAY['free'::text, 'members_only'::text]))),
  CONSTRAINT "episodes_check" CHECK (((status <> 'published'::text) OR ((NULLIF(btrim(video_provider), ''::text) IS NOT NULL) AND (NULLIF(btrim(video_reference), ''::text) IS
    NOT NULL) AND (duration_seconds IS NOT NULL) AND (approved_by IS NOT NULL) AND (published_at IS NOT NULL)))),
  CONSTRAINT "episodes_duration_seconds_check" CHECK ((duration_seconds > 0)),
  CONSTRAINT "episodes_narration_language_check" CHECK ((narration_language = ANY (ARRAY['bn'::text, 'en'::text]))),
  CONSTRAINT "episodes_pkey" PRIMARY KEY (id),
  CONSTRAINT "episodes_published_editorial_check" CHECK (((status <> 'published'::text) OR ((NULLIF(btrim(discipline), ''::text) IS
    NOT NULL) AND (NULLIF(btrim(notes_en), ''::text) IS NOT NULL) AND (NULLIF(btrim(notes_bn), ''::text) IS NOT NULL) AND (reviewed_at IS NOT NULL)))),
  CONSTRAINT "episodes_status_check" CHECK ((status = ANY (ARRAY['draft'::text, 'submitted'::text, 'under_review'::text, 'changes_requested'::text, 'published'::text]))),
  CONSTRAINT "episodes_title_check" CHECK ((btrim(title) <> ''::text))
);

ALTER TABLE "public"."episodes"
  ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE "public"."episodes" FROM "anon", "authenticated";

CREATE TABLE "public"."feedback_submissions" (
  "id"            text                     NOT NULL,
  "author_id"     text                     NOT NULL,
  "category"      text                     NOT NULL,
  "message"       text                     NOT NULL,
  "contact_email" text,
  "created_at"    timestamp with time zone NOT NULL,
  CONSTRAINT "feedback_submissions_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."feedback_submissions"
  ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE "public"."feedback_submissions" FROM "anon", "authenticated";

CREATE TABLE "public"."institutional_inquiries" (
  "id"         text NOT NULL,
  "email"      text NOT NULL,
  "created_at" text NOT NULL,
  CONSTRAINT "institutional_inquiries_email_check"
    CHECK (((length(email) <= 254) AND (email = lower(btrim(email))) AND (email ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'::text))),
  CONSTRAINT "institutional_inquiries_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."institutional_inquiries"
  ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE "public"."institutional_inquiries" FROM "anon", "authenticated";

CREATE TABLE "public"."journal_club_sessions" (
  "id"               text                     NOT NULL,
  "host_id"          text                     NOT NULL,
  "research_item_id" text                     NOT NULL,
  "title"            text                     NOT NULL,
  "description"      text                     NOT NULL,
  "scheduled_at"     timestamp with time zone NOT NULL,
  "duration_minutes" integer                  NOT NULL,
  "location"         text                     NOT NULL,
  "status"           text                     NOT NULL,
  "created_at"       timestamp with time zone NOT NULL,
  "updated_at"       timestamp with time zone NOT NULL,
  "cancelled_at"     timestamp with time zone,
  CONSTRAINT "journal_club_sessions_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."journal_club_sessions"
  ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE "public"."journal_club_sessions" FROM "anon", "authenticated";

CREATE TABLE "public"."maintenance_reports" (
  "id"          bigint                   NOT NULL DEFAULT nextval('public.maintenance_reports_id_seq'::regclass),
  "job"         text                     NOT NULL,
  "payload"     jsonb                    NOT NULL,
  "captured_at" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "maintenance_reports_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."maintenance_reports"
  ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE "public"."maintenance_reports" FROM "anon", "authenticated";

CREATE TABLE "public"."media_assets" (
  "id"           text                     NOT NULL,
  "batch_id"     text                     NOT NULL,
  "filename"     text                     NOT NULL,
  "content_type" text                     NOT NULL,
  "size_bytes"   bigint                   NOT NULL,
  "object_key"   text                     NOT NULL,
  "kind"         text                     NOT NULL DEFAULT 'other'::text,
  "tags"         jsonb                    NOT NULL DEFAULT '[]'::jsonb,
  "status"       text                     NOT NULL DEFAULT 'pending'::text,
  "created_at"   timestamp with time zone NOT NULL,
  "uploaded_at"  timestamp with time zone,
  CONSTRAINT "media_assets_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."media_assets"
  ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE "public"."media_assets" FROM "anon", "authenticated";

CREATE TABLE "public"."media_batches" (
  "id"           text                     NOT NULL,
  "owner_id"     text                     NOT NULL,
  "label"        text                     NOT NULL,
  "status"       text                     NOT NULL DEFAULT 'draft'::text,
  "created_at"   timestamp with time zone NOT NULL,
  "updated_at"   timestamp with time zone NOT NULL,
  "published_at" timestamp with time zone,
  CONSTRAINT "media_batches_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."media_batches"
  ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE "public"."media_batches" FROM "anon", "authenticated";

CREATE TABLE "public"."media_transcode_jobs" (
  "id"            text                     NOT NULL,
  "asset_id"      text                     NOT NULL,
  "source_key"    text                     NOT NULL,
  "output_prefix" text                     NOT NULL,
  "status"        text                     NOT NULL DEFAULT 'queued'::text,
  "attempts"      integer                  NOT NULL DEFAULT 0,
  "error"         text,
  "created_at"    timestamp with time zone NOT NULL,
  "updated_at"    timestamp with time zone NOT NULL,
  "started_at"    timestamp with time zone,
  "completed_at"  timestamp with time zone,
  CONSTRAINT "media_transcode_jobs_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."media_transcode_jobs"
  ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE "public"."media_transcode_jobs" FROM "anon", "authenticated";

CREATE TABLE "public"."member_preferences" (
  "user_id"                 text                     NOT NULL,
  "theme"                   text                     NOT NULL,
  "font_scale"              integer                  NOT NULL,
  "email_dispatch"          boolean                  NOT NULL,
  "system_push"             boolean                  NOT NULL,
  "weekly_roundups"         boolean                  NOT NULL,
  "screen_reader_optimized" boolean                  NOT NULL,
  "updated_at"              timestamp with time zone NOT NULL,
  "auto_reconcile_payments" boolean                  NOT NULL DEFAULT false,
  "notify_security"         boolean                  NOT NULL DEFAULT true,
  "notify_membership"       boolean                  NOT NULL DEFAULT true,
  "notify_content"          boolean                  NOT NULL DEFAULT true,
  "notify_community"        boolean                  NOT NULL DEFAULT true,
  "notify_sessions"         boolean                  NOT NULL DEFAULT true,
  "brand_sound"             boolean                  NOT NULL DEFAULT true,
  CONSTRAINT "member_preferences_pkey" PRIMARY KEY (user_id)
);

ALTER TABLE "public"."member_preferences"
  ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE "public"."member_preferences" FROM "anon", "authenticated";

CREATE TABLE "public"."membership_payments" (
  "id"                 uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "user_id"            text                     NOT NULL,
  "provider"           text                     NOT NULL,
  "provider_reference" text,
  "amount_minor"       bigint                   NOT NULL,
  "currency"           text                     NOT NULL,
  "status"             text                     NOT NULL DEFAULT 'pending'::text,
  "confirmed_at"       timestamp with time zone,
  "created_at"         timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at"         timestamp with time zone NOT NULL DEFAULT now(),
  "access_days"        integer,
  "access_applied_at"  timestamp with time zone,
  "plan_code"          text,
  "gateway_payment_id" text,
  "gateway_trx_id"     text,
  "refunded_at"        timestamp with time zone,
  "refund_reference"   text,
  CONSTRAINT "membership_payments_access_days_check" CHECK ((access_days > 0)),
  CONSTRAINT "membership_payments_amount_minor_check" CHECK ((amount_minor > 0)),
  CONSTRAINT "membership_payments_applied_check"
    CHECK (((access_applied_at IS NULL) OR ((status = ANY (ARRAY['confirmed'::text, 'refunded'::text])) AND (access_applied_at >= confirmed_at)))),
  CONSTRAINT "membership_payments_check" CHECK (((status <> ALL (ARRAY['confirmed'::text, 'refunded'::text])) OR ((NULLIF(btrim(provider_reference), ''::text) IS
    NOT NULL) AND (confirmed_at IS NOT NULL)))),
  CONSTRAINT "membership_payments_confirmed_term_check" CHECK (((status <> ALL (ARRAY['confirmed'::text, 'refunded'::text])) OR (access_days IS NOT NULL))),
  CONSTRAINT "membership_payments_currency_check" CHECK ((currency ~ '^[A-Z]{3}$'::text)),
  CONSTRAINT "membership_payments_pkey" PRIMARY KEY (id),
  CONSTRAINT "membership_payments_provider_check" CHECK ((btrim(provider) <> ''::text)),
  CONSTRAINT "membership_payments_provider_provider_reference_key" UNIQUE (PROVIDER, provider_reference),
  CONSTRAINT "membership_payments_refunded_check" CHECK (((refunded_at IS NULL) OR (status = 'refunded'::text))),
  CONSTRAINT "membership_payments_status_check" CHECK ((status = ANY (ARRAY['pending'::text, 'confirmed'::text, 'failed'::text, 'cancelled'::text, 'refunded'::text])))
);

ALTER TABLE "public"."membership_payments"
  ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE "public"."membership_payments" FROM "anon", "authenticated";

CREATE TABLE "public"."memberships" (
  "user_id"          text                     NOT NULL,
  "access_starts_at" timestamp with time zone NOT NULL,
  "access_ends_at"   timestamp with time zone NOT NULL,
  "revoked_at"       timestamp with time zone,
  "updated_at"       timestamp with time zone NOT NULL DEFAULT now(),
  "tier"             text,
  "plan_code"        text,
  CONSTRAINT "memberships_check" CHECK ((access_ends_at > access_starts_at)),
  CONSTRAINT "memberships_pkey" PRIMARY KEY (user_id)
);

ALTER TABLE "public"."memberships"
  ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE "public"."memberships" FROM "anon", "authenticated";

CREATE TABLE "public"."notifications" (
  "id"           text                     NOT NULL,
  "recipient_id" text                     NOT NULL,
  "type"         text                     NOT NULL,
  "title"        text                     NOT NULL,
  "body"         text                     NOT NULL,
  "href"         text                     NOT NULL,
  "dedupe_key"   text                     NOT NULL,
  "read_at"      timestamp with time zone,
  "created_at"   timestamp with time zone NOT NULL,
  "params"       jsonb,
  "category"     text,
  CONSTRAINT "notifications_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."notifications"
  ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE "public"."notifications" FROM "anon", "authenticated";

CREATE TABLE "public"."operational_calendar_actions" (
  "id"           text                     NOT NULL,
  "event_id"     text                     NOT NULL,
  "kind"         text                     NOT NULL,
  "confirmed_by" text                     NOT NULL,
  "note"         text,
  "created_at"   timestamp with time zone NOT NULL,
  CONSTRAINT "operational_calendar_actions_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."operational_calendar_actions"
  ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE "public"."operational_calendar_actions" FROM "anon", "authenticated";

CREATE TABLE "public"."operational_calendar_events" (
  "id"              text                     NOT NULL,
  "name"            text                     NOT NULL,
  "window_start"    timestamp with time zone NOT NULL,
  "window_end"      timestamp with time zone NOT NULL,
  "timezone"        text                     NOT NULL,
  "region"          text                     NOT NULL,
  "recurrence"      text                     NOT NULL,
  "recurrence_rule" text,
  "confidence"      text                     NOT NULL,
  "expected_impact" text                     NOT NULL,
  "critical_paths"  text[]                   NOT NULL DEFAULT '{}'::text[],
  "expires_at"      timestamp with time zone,
  "owner"           text                     NOT NULL,
  "notes"           text,
  CONSTRAINT "operational_calendar_events_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."operational_calendar_events"
  ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE "public"."operational_calendar_events" FROM "anon", "authenticated";

CREATE TABLE "public"."outbox_events" (
  "id"           text                     NOT NULL,
  "type"         text                     NOT NULL,
  "payload"      jsonb                    NOT NULL,
  "dedupe_key"   text,
  "status"       text                     NOT NULL DEFAULT 'pending'::text,
  "attempts"     integer                  NOT NULL DEFAULT 0,
  "available_at" timestamp with time zone NOT NULL DEFAULT now(),
  "locked_at"    timestamp with time zone,
  "last_error"   text,
  "created_at"   timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at"   timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "outbox_events_pkey" PRIMARY KEY (id),
  CONSTRAINT "outbox_events_status_check" CHECK ((status = ANY (ARRAY['pending'::text, 'processing'::text, 'published'::text, 'failed'::text])))
);

ALTER TABLE "public"."outbox_events"
  ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE "public"."outbox_events" FROM "anon", "authenticated";

CREATE TABLE "public"."playback_streams" (
  "id"                text                     NOT NULL,
  "user_id"           text                     NOT NULL,
  "device_id"         text,
  "episode_id"        uuid,
  "started_at"        timestamp with time zone NOT NULL,
  "last_heartbeat_at" timestamp with time zone NOT NULL,
  "ended_at"          timestamp with time zone,
  CONSTRAINT "playback_streams_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."playback_streams"
  ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE "public"."playback_streams" FROM "anon", "authenticated";

CREATE TABLE "public"."revenue_entries" (
  "id"          text                     NOT NULL,
  "label"       text                     NOT NULL,
  "source"      text                     NOT NULL,
  "amount"      integer                  NOT NULL,
  "status"      text                     NOT NULL,
  "recorded_by" text                     NOT NULL,
  "recorded_at" timestamp with time zone NOT NULL,
  "updated_at"  timestamp with time zone NOT NULL,
  CONSTRAINT "revenue_entries_amount_positive" CHECK ((amount > 0)),
  CONSTRAINT "revenue_entries_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."revenue_entries"
  ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE "public"."revenue_entries" FROM "anon", "authenticated";

CREATE TABLE "public"."saved_items" (
  "user_id"  text                     NOT NULL,
  "item_id"  text                     NOT NULL,
  "saved_at" timestamp with time zone NOT NULL,
  CONSTRAINT "saved_items_pkey" PRIMARY KEY (user_id, item_id)
);

ALTER TABLE "public"."saved_items"
  ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE "public"."saved_items" FROM "anon", "authenticated";

CREATE TABLE "public"."scholar_verifications" (
  "id"              text                     NOT NULL,
  "applicant_id"    text                     NOT NULL,
  "status"          text                     NOT NULL DEFAULT 'draft'::text,
  "display_name"    text                     NOT NULL,
  "degrees"         jsonb                    NOT NULL DEFAULT '[]'::jsonb,
  "affiliations"    jsonb                    NOT NULL DEFAULT '[]'::jsonb,
  "portfolio"       text                     NOT NULL DEFAULT ''::text,
  "specializations" jsonb                    NOT NULL DEFAULT '[]'::jsonb,
  "languages"       jsonb                    NOT NULL DEFAULT '[]'::jsonb,
  "review_note"     text,
  "reviewed_by"     text,
  "submitted_at"    timestamp with time zone,
  "reviewed_at"     timestamp with time zone,
  "created_at"      timestamp with time zone NOT NULL,
  "updated_at"      timestamp with time zone NOT NULL,
  CONSTRAINT "scholar_verifications_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."scholar_verifications"
  ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE "public"."scholar_verifications" FROM "anon", "authenticated";

CREATE TABLE "public"."scholar_waitlist" (
  "email"     text                     NOT NULL,
  "joined_at" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "scholar_waitlist_email_check"
    CHECK (((length(email) <= 254) AND (email = lower(btrim(email))) AND (email ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'::text))),
  CONSTRAINT "scholar_waitlist_pkey" PRIMARY KEY (email)
);

ALTER TABLE "public"."scholar_waitlist"
  ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE "public"."scholar_waitlist" FROM "anon", "authenticated";

CREATE TABLE "public"."session_rsvps" (
  "id"         text                     NOT NULL,
  "session_id" text                     NOT NULL,
  "member_id"  text                     NOT NULL,
  "status"     text                     NOT NULL,
  "created_at" timestamp with time zone NOT NULL,
  "updated_at" timestamp with time zone NOT NULL,
  CONSTRAINT "session_rsvps_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."session_rsvps"
  ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE "public"."session_rsvps" FROM "anon", "authenticated";

CREATE TABLE "public"."video_productions" (
  "id"         text                     NOT NULL,
  "title"      text                     NOT NULL,
  "language"   text                     NOT NULL,
  "format"     text                     NOT NULL,
  "status"     text                     NOT NULL,
  "created_by" text                     NOT NULL,
  "created_at" timestamp with time zone NOT NULL,
  "updated_at" timestamp with time zone NOT NULL,
  CONSTRAINT "video_productions_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."video_productions"
  ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE "public"."video_productions" FROM "anon", "authenticated";

CREATE TABLE "public"."watch_progress" (
  "user_id"          text                     NOT NULL,
  "episode_id"       uuid                     NOT NULL,
  "position_seconds" integer                  NOT NULL DEFAULT 0,
  "completed_at"     timestamp with time zone,
  "updated_at"       timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "watch_progress_pkey" PRIMARY KEY (user_id, episode_id),
  CONSTRAINT "watch_progress_position_seconds_check" CHECK ((position_seconds >= 0))
);

ALTER TABLE "public"."watch_progress"
  ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE "public"."watch_progress" FROM "anon", "authenticated";

ALTER SEQUENCE "public"."maintenance_reports_id_seq" OWNED BY "public"."maintenance_reports"."id";

ALTER TABLE "public"."auth_admin_audit"
  ADD CONSTRAINT "auth_admin_audit_user_id_fkey" FOREIGN KEY (user_id) REFERENCES public.auth_users(id) ON DELETE SET NULL;

ALTER TABLE "public"."auth_devices"
  ADD CONSTRAINT "auth_devices_user_id_fkey" FOREIGN KEY (user_id) REFERENCES public.auth_users(id) ON DELETE CASCADE;

ALTER TABLE "public"."auth_recovery_codes"
  ADD CONSTRAINT "auth_recovery_codes_user_id_fkey" FOREIGN KEY (user_id) REFERENCES public.auth_users(id) ON DELETE CASCADE;

ALTER TABLE "public"."auth_sessions"
  ADD CONSTRAINT "auth_sessions_user_id_fkey" FOREIGN KEY (user_id) REFERENCES public.auth_users(id) ON DELETE CASCADE;

ALTER TABLE "public"."auth_totp_credentials"
  ADD CONSTRAINT "auth_totp_credentials_user_id_fkey" FOREIGN KEY (user_id) REFERENCES public.auth_users(id) ON DELETE CASCADE;

ALTER TABLE "public"."auth_verification_codes"
  ADD CONSTRAINT "auth_verification_codes_user_id_fkey" FOREIGN KEY (user_id) REFERENCES public.auth_users(id) ON DELETE CASCADE;

ALTER TABLE "public"."episode_publishers"
  ADD CONSTRAINT "episode_publishers_granted_by_fkey" FOREIGN KEY (granted_by) REFERENCES public.auth_users(id);

ALTER TABLE "public"."episode_publishers"
  ADD CONSTRAINT "episode_publishers_user_id_fkey" FOREIGN KEY (user_id) REFERENCES public.auth_users(id) ON DELETE CASCADE;

ALTER TABLE "public"."episodes"
  ADD CONSTRAINT "episodes_approved_by_fkey" FOREIGN KEY (approved_by) REFERENCES public.auth_users(id);

ALTER TABLE "public"."episode_caption_tracks"
  ADD CONSTRAINT "episode_caption_tracks_episode_id_fkey" FOREIGN KEY (episode_id) REFERENCES public.episodes(id) ON DELETE CASCADE;

ALTER TABLE "public"."episodes"
  ADD CONSTRAINT "episodes_research_item_id_fkey" FOREIGN KEY (research_item_id) REFERENCES public.content_items(id);

ALTER TABLE "public"."content_items"
  ADD CONSTRAINT "content_items_paper_pdf_asset_id_fkey" FOREIGN KEY (paper_pdf_asset_id) REFERENCES public.media_assets(id);

ALTER TABLE "public"."episode_caption_tracks"
  ADD CONSTRAINT "episode_caption_tracks_asset_id_fkey" FOREIGN KEY (asset_id) REFERENCES public.media_assets(id);

ALTER TABLE "public"."episodes"
  ADD CONSTRAINT "episodes_cover_asset_id_fkey" FOREIGN KEY (cover_asset_id) REFERENCES public.media_assets(id);

ALTER TABLE "public"."media_assets"
  ADD CONSTRAINT "media_assets_batch_id_fkey" FOREIGN KEY (batch_id) REFERENCES public.media_batches(id) ON DELETE CASCADE;

ALTER TABLE "public"."membership_payments"
  ADD CONSTRAINT "membership_payments_user_id_fkey" FOREIGN KEY (user_id) REFERENCES public.auth_users(id);

ALTER TABLE "public"."memberships"
  ADD CONSTRAINT "memberships_user_id_fkey" FOREIGN KEY (user_id) REFERENCES public.auth_users(id) ON DELETE CASCADE;

ALTER TABLE "public"."playback_streams"
  ADD CONSTRAINT "playback_streams_device_id_fkey" FOREIGN KEY (device_id) REFERENCES public.auth_devices(id) ON DELETE SET NULL;

ALTER TABLE "public"."playback_streams"
  ADD CONSTRAINT "playback_streams_episode_id_fkey" FOREIGN KEY (episode_id) REFERENCES public.episodes(id) ON DELETE SET NULL;

ALTER TABLE "public"."playback_streams"
  ADD CONSTRAINT "playback_streams_user_id_fkey" FOREIGN KEY (user_id) REFERENCES public.auth_users(id) ON DELETE CASCADE;

ALTER TABLE "public"."watch_progress"
  ADD CONSTRAINT "watch_progress_episode_id_fkey" FOREIGN KEY (episode_id) REFERENCES public.episodes(id) ON DELETE CASCADE;

ALTER TABLE "public"."watch_progress"
  ADD CONSTRAINT "watch_progress_user_id_fkey" FOREIGN KEY (user_id) REFERENCES public.auth_users(id) ON DELETE CASCADE;

CREATE INDEX admin_tasks_assignee_idx ON public.admin_tasks USING btree (assignee_id);

CREATE INDEX admin_tasks_status_updated_idx ON public.admin_tasks USING btree (status, updated_at);

CREATE INDEX admin_tasks_updated_id_idx ON public.admin_tasks USING btree (updated_at DESC, id DESC);

CREATE INDEX analytics_events_episode_id_occurred_at_idx ON public.analytics_events USING btree (episode_id, occurred_at);

CREATE INDEX analytics_events_name_occurred_at_idx ON public.analytics_events USING btree (name, occurred_at);

CREATE INDEX announcements_created_id_idx ON public.announcements USING btree (created_at DESC, id DESC);

CREATE INDEX auth_admin_audit_user_created_idx ON public.auth_admin_audit USING btree (user_id, created_at);

CREATE INDEX auth_recovery_codes_user_id_idx ON public.auth_recovery_codes USING btree (user_id);

CREATE INDEX auth_sessions_family_id_idx ON public.auth_sessions USING btree (family_id);

CREATE INDEX auth_sessions_user_id_idx ON public.auth_sessions USING btree (user_id);

CREATE UNIQUE INDEX auth_users_phone_number_key ON public.auth_users USING btree (phone_number)
  WHERE (phone_number IS NOT NULL);

CREATE INDEX auth_users_roles_gin_idx ON public.auth_users USING gin (roles);

CREATE INDEX auth_verification_codes_code_hash_idx ON public.auth_verification_codes USING btree (code_hash);

CREATE INDEX auth_verification_codes_user_purpose_idx ON public.auth_verification_codes USING btree (user_id, purpose);

CREATE INDEX community_replies_moderation_created_id_idx ON public.community_replies USING btree (moderation_state, created_at DESC, id DESC);

CREATE INDEX community_replies_thread_id_created_at_idx ON public.community_replies USING btree (thread_id, created_at);

CREATE UNIQUE INDEX community_reports_reporter_target_uidx ON public.community_reports USING btree (reporter_id, target_type, target_id);

CREATE INDEX community_reports_status_created_at_idx ON public.community_reports USING btree (status, created_at, id);

CREATE INDEX community_thread_saves_user_id_saved_at_thread_id_idx ON public.community_thread_saves USING btree (user_id, saved_at, thread_id);

CREATE INDEX community_thread_votes_voter_id_idx ON public.community_thread_votes USING btree (voter_id, thread_id);

CREATE INDEX community_threads_author_id_created_at_idx ON public.community_threads USING btree (author_id, created_at);

CREATE INDEX community_threads_category_created_at_idx ON public.community_threads USING btree (category, created_at);

CREATE INDEX community_threads_created_at_id_idx ON public.community_threads USING btree (created_at, id);

CREATE INDEX content_items_author_id_published_at_idx ON public.content_items USING btree (author_id, published_at);

CREATE INDEX content_items_paper_pdf_asset_id_idx ON public.content_items USING btree (paper_pdf_asset_id);

CREATE INDEX content_items_status_published_at_idx ON public.content_items USING btree (status, published_at);

CREATE INDEX content_items_tags_gin_idx ON public.content_items USING gin (tags);

CREATE INDEX curriculum_units_created_id_idx ON public.curriculum_units USING btree (created_at DESC, id DESC);

CREATE INDEX episode_caption_tracks_asset_id_idx ON public.episode_caption_tracks USING btree (asset_id);

CREATE INDEX episode_publishers_granted_by_idx ON public.episode_publishers USING btree (granted_by);

CREATE INDEX episodes_approved_by_idx ON public.episodes USING btree (approved_by);

CREATE INDEX episodes_cover_asset_id_idx ON public.episodes USING btree (cover_asset_id);

CREATE INDEX episodes_published_catalog_idx ON public.episodes USING btree (published_at DESC, id DESC)
  WHERE (status = 'published'::text);

CREATE INDEX episodes_research_item_id_idx ON public.episodes USING btree (research_item_id);

CREATE INDEX feedback_submissions_created_id_idx ON public.feedback_submissions USING btree (created_at DESC, id DESC);

CREATE INDEX journal_club_sessions_scheduled_at_idx ON public.journal_club_sessions USING btree (scheduled_at, id);

CREATE INDEX media_assets_batch_id_idx ON public.media_assets USING btree (batch_id, created_at, id);

CREATE UNIQUE INDEX media_assets_object_key_uidx ON public.media_assets USING btree (object_key);

CREATE INDEX media_batches_created_at_idx ON public.media_batches USING btree (created_at, id);

CREATE INDEX media_transcode_jobs_claim_idx ON public.media_transcode_jobs USING btree (attempts, created_at, id);

CREATE UNIQUE INDEX media_transcode_jobs_live_asset_uidx ON public.media_transcode_jobs USING btree (asset_id)
  WHERE (status = ANY (ARRAY['queued'::text, 'running'::text]));

CREATE INDEX membership_payments_gateway_payment_id_idx ON public.membership_payments USING btree (gateway_payment_id);

CREATE INDEX membership_payments_status_created_idx ON public.membership_payments USING btree (status, created_at DESC);

CREATE INDEX membership_payments_user_id_idx ON public.membership_payments USING btree (user_id);

CREATE INDEX notifications_recipient_category_idx ON public.notifications USING btree (recipient_id, category, created_at);

CREATE INDEX notifications_recipient_created_at_idx ON public.notifications USING btree (recipient_id, created_at, id);

CREATE UNIQUE INDEX notifications_recipient_dedupe_uidx ON public.notifications USING btree (recipient_id, dedupe_key);

CREATE INDEX notifications_recipient_unread_idx ON public.notifications USING btree (recipient_id)
  WHERE (read_at IS NULL);

CREATE INDEX operational_calendar_actions_event_id_idx ON public.operational_calendar_actions USING btree (event_id);

CREATE INDEX operational_calendar_events_window_start_idx ON public.operational_calendar_events USING btree (window_start);

CREATE INDEX outbox_events_claim_idx ON public.outbox_events USING btree (available_at)
  WHERE (status = 'pending'::text);

CREATE UNIQUE INDEX outbox_events_dedupe_uidx ON public.outbox_events USING btree (dedupe_key)
  WHERE (dedupe_key IS NOT NULL);

CREATE INDEX playback_streams_device_id_idx ON public.playback_streams USING btree (device_id);

CREATE INDEX playback_streams_episode_id_idx ON public.playback_streams USING btree (episode_id);

CREATE INDEX playback_streams_user_active_idx ON public.playback_streams USING btree (user_id, ended_at);

CREATE INDEX revenue_entries_recorded_id_idx ON public.revenue_entries USING btree (recorded_at DESC, id DESC);

CREATE INDEX saved_items_user_id_saved_at_item_id_idx ON public.saved_items USING btree (user_id, saved_at, item_id);

CREATE UNIQUE INDEX scholar_verifications_applicant_id_idx ON public.scholar_verifications USING btree (applicant_id);

CREATE INDEX scholar_verifications_status_submitted_at_idx ON public.scholar_verifications USING btree (status, submitted_at);

CREATE INDEX scholar_verifications_status_updated_id_idx ON public.scholar_verifications USING btree (status, updated_at DESC, id DESC);

CREATE UNIQUE INDEX session_rsvps_session_member_uidx ON public.session_rsvps USING btree (session_id, member_id);

CREATE INDEX session_rsvps_session_status_idx ON public.session_rsvps USING btree (session_id, status);

CREATE INDEX video_productions_created_id_idx ON public.video_productions USING btree (created_at DESC, id DESC);

CREATE INDEX watch_progress_episode_id_idx ON public.watch_progress USING btree (episode_id);

CREATE INDEX watch_progress_resume_idx ON public.watch_progress USING btree (user_id, updated_at DESC)
  WHERE (completed_at IS NULL);

CREATE POLICY "admin_tasks_app_all" ON "public"."admin_tasks"
  FOR ALL
  TO "okkhor_app"
  USING (true)
  WITH CHECK (true);

CREATE POLICY "analytics_events_app_all" ON "public"."analytics_events"
  FOR ALL
  TO "okkhor_app"
  USING (true)
  WITH CHECK (true);

CREATE POLICY "announcements_app_all" ON "public"."announcements"
  FOR ALL
  TO "okkhor_app"
  USING (true)
  WITH CHECK (true);

CREATE POLICY "auth_admin_audit_app_all" ON "public"."auth_admin_audit"
  FOR ALL
  TO "okkhor_app"
  USING (true)
  WITH CHECK (true);

CREATE POLICY "auth_devices_app_all" ON "public"."auth_devices"
  FOR ALL
  TO "okkhor_app"
  USING (true)
  WITH CHECK (true);

CREATE POLICY "auth_recovery_codes_app_all" ON "public"."auth_recovery_codes"
  FOR ALL
  TO "okkhor_app"
  USING (true)
  WITH CHECK (true);

CREATE POLICY "auth_sessions_app_all" ON "public"."auth_sessions"
  FOR ALL
  TO "okkhor_app"
  USING (true)
  WITH CHECK (true);

CREATE POLICY "auth_totp_credentials_app_all" ON "public"."auth_totp_credentials"
  FOR ALL
  TO "okkhor_app"
  USING (true)
  WITH CHECK (true);

CREATE POLICY "auth_users_app_all" ON "public"."auth_users"
  FOR ALL
  TO "okkhor_app"
  USING (true)
  WITH CHECK (true);

CREATE POLICY "auth_verification_codes_app_all" ON "public"."auth_verification_codes"
  FOR ALL
  TO "okkhor_app"
  USING (true)
  WITH CHECK (true);

CREATE POLICY "community_replies_app_all" ON "public"."community_replies"
  FOR ALL
  TO "okkhor_app"
  USING (true)
  WITH CHECK (true);

CREATE POLICY "community_reports_app_all" ON "public"."community_reports"
  FOR ALL
  TO "okkhor_app"
  USING (true)
  WITH CHECK (true);

CREATE POLICY "community_thread_saves_app_all" ON "public"."community_thread_saves"
  FOR ALL
  TO "okkhor_app"
  USING (true)
  WITH CHECK (true);

CREATE POLICY "community_thread_votes_app_all" ON "public"."community_thread_votes"
  FOR ALL
  TO "okkhor_app"
  USING (true)
  WITH CHECK (true);

CREATE POLICY "community_threads_app_all" ON "public"."community_threads"
  FOR ALL
  TO "okkhor_app"
  USING (true)
  WITH CHECK (true);

CREATE POLICY "content_items_app_all" ON "public"."content_items"
  FOR ALL
  TO "okkhor_app"
  USING (true)
  WITH CHECK (true);

CREATE POLICY "curriculum_units_app_all" ON "public"."curriculum_units"
  FOR ALL
  TO "okkhor_app"
  USING (true)
  WITH CHECK (true);

CREATE POLICY "episode_caption_tracks_app_all" ON "public"."episode_caption_tracks"
  FOR ALL
  TO "okkhor_app"
  USING (true)
  WITH CHECK (true);

CREATE POLICY "episode_publishers_app_all" ON "public"."episode_publishers"
  FOR ALL
  TO "okkhor_app"
  USING (true)
  WITH CHECK (true);

CREATE POLICY "episodes_app_all" ON "public"."episodes"
  FOR ALL
  TO "okkhor_app"
  USING (true)
  WITH CHECK (true);

CREATE POLICY "feedback_submissions_app_all" ON "public"."feedback_submissions"
  FOR ALL
  TO "okkhor_app"
  USING (true)
  WITH CHECK (true);

CREATE POLICY "institutional_inquiries_app_all" ON "public"."institutional_inquiries"
  FOR ALL
  TO "okkhor_app"
  USING (true)
  WITH CHECK (true);

CREATE POLICY "journal_club_sessions_app_all" ON "public"."journal_club_sessions"
  FOR ALL
  TO "okkhor_app"
  USING (true)
  WITH CHECK (true);

CREATE POLICY "media_assets_app_all" ON "public"."media_assets"
  FOR ALL
  TO "okkhor_app"
  USING (true)
  WITH CHECK (true);

CREATE POLICY "media_batches_app_all" ON "public"."media_batches"
  FOR ALL
  TO "okkhor_app"
  USING (true)
  WITH CHECK (true);

CREATE POLICY "media_transcode_jobs_app_all" ON "public"."media_transcode_jobs"
  FOR ALL
  TO "okkhor_app"
  USING (true)
  WITH CHECK (true);

CREATE POLICY "member_preferences_app_all" ON "public"."member_preferences"
  FOR ALL
  TO "okkhor_app"
  USING (true)
  WITH CHECK (true);

CREATE POLICY "membership_payments_app_all" ON "public"."membership_payments"
  FOR ALL
  TO "okkhor_app"
  USING (true)
  WITH CHECK (true);

CREATE POLICY "memberships_app_all" ON "public"."memberships"
  FOR ALL
  TO "okkhor_app"
  USING (true)
  WITH CHECK (true);

CREATE POLICY "notifications_app_all" ON "public"."notifications"
  FOR ALL
  TO "okkhor_app"
  USING (true)
  WITH CHECK (true);

CREATE POLICY "operational_calendar_actions_app_all" ON "public"."operational_calendar_actions"
  FOR ALL
  TO "okkhor_app"
  USING (true)
  WITH CHECK (true);

CREATE POLICY "operational_calendar_events_app_all" ON "public"."operational_calendar_events"
  FOR ALL
  TO "okkhor_app"
  USING (true)
  WITH CHECK (true);

CREATE POLICY "outbox_events_app_all" ON "public"."outbox_events"
  FOR ALL
  TO "okkhor_app"
  USING (true)
  WITH CHECK (true);

CREATE POLICY "playback_streams_app_all" ON "public"."playback_streams"
  FOR ALL
  TO "okkhor_app"
  USING (true)
  WITH CHECK (true);

CREATE POLICY "revenue_entries_app_all" ON "public"."revenue_entries"
  FOR ALL
  TO "okkhor_app"
  USING (true)
  WITH CHECK (true);

CREATE POLICY "saved_items_app_all" ON "public"."saved_items"
  FOR ALL
  TO "okkhor_app"
  USING (true)
  WITH CHECK (true);

CREATE POLICY "scholar_verifications_app_all" ON "public"."scholar_verifications"
  FOR ALL
  TO "okkhor_app"
  USING (true)
  WITH CHECK (true);

CREATE POLICY "scholar_waitlist_app_all" ON "public"."scholar_waitlist"
  FOR ALL
  TO "okkhor_app"
  USING (true)
  WITH CHECK (true);

CREATE POLICY "session_rsvps_app_all" ON "public"."session_rsvps"
  FOR ALL
  TO "okkhor_app"
  USING (true)
  WITH CHECK (true);

CREATE POLICY "video_productions_app_all" ON "public"."video_productions"
  FOR ALL
  TO "okkhor_app"
  USING (true)
  WITH CHECK (true);

CREATE POLICY "watch_progress_app_all" ON "public"."watch_progress"
  FOR ALL
  TO "okkhor_app"
  USING (true)
  WITH CHECK (true);

-- `COMMENT ON EXTENSION "pg_cron"` is intentionally dropped: pg_cron is optional here, so the
-- vanilla CI / self-hosted Postgres (which has no pg_cron) must not fail on it. If a future
-- `supabase db pull` re-capture reintroduces it, delete it again or move it inside the guarded
-- pg_cron block near the top of this file.

REVOKE ALL ON SCHEMA "public" FROM "okkhor_app";

GRANT USAGE ON SCHEMA "public" TO "okkhor_app";

REVOKE ALL ON SEQUENCE "public"."maintenance_reports_id_seq" FROM "postgres";

GRANT SELECT, UPDATE, USAGE ON SEQUENCE "public"."maintenance_reports_id_seq" TO "postgres";

GRANT SELECT, UPDATE, USAGE ON SEQUENCE "public"."maintenance_reports_id_seq" TO "service_role";

GRANT DELETE, INSERT, SELECT, UPDATE ON TABLE "public"."admin_tasks" TO "okkhor_app";

REVOKE ALL ON TABLE "public"."admin_tasks" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."admin_tasks" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."admin_tasks" TO "service_role";

GRANT DELETE, INSERT, SELECT, UPDATE ON TABLE "public"."analytics_events" TO "okkhor_app";

REVOKE ALL ON TABLE "public"."analytics_events" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."analytics_events" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."analytics_events" TO "service_role";

GRANT DELETE, INSERT, SELECT, UPDATE ON TABLE "public"."announcements" TO "okkhor_app";

REVOKE ALL ON TABLE "public"."announcements" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."announcements" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."announcements" TO "service_role";

GRANT DELETE, INSERT, SELECT, UPDATE ON TABLE "public"."auth_admin_audit" TO "okkhor_app";

REVOKE ALL ON TABLE "public"."auth_admin_audit" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."auth_admin_audit" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."auth_admin_audit" TO "service_role";

GRANT DELETE, INSERT, SELECT, UPDATE ON TABLE "public"."auth_devices" TO "okkhor_app";

REVOKE ALL ON TABLE "public"."auth_devices" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."auth_devices" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."auth_devices" TO "service_role";

GRANT DELETE, INSERT, SELECT, UPDATE ON TABLE "public"."auth_recovery_codes" TO "okkhor_app";

REVOKE ALL ON TABLE "public"."auth_recovery_codes" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."auth_recovery_codes" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."auth_recovery_codes" TO "service_role";

GRANT DELETE, INSERT, SELECT, UPDATE ON TABLE "public"."auth_sessions" TO "okkhor_app";

REVOKE ALL ON TABLE "public"."auth_sessions" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."auth_sessions" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."auth_sessions" TO "service_role";

GRANT DELETE, INSERT, SELECT, UPDATE ON TABLE "public"."auth_totp_credentials" TO "okkhor_app";

REVOKE ALL ON TABLE "public"."auth_totp_credentials" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."auth_totp_credentials" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."auth_totp_credentials" TO "service_role";

GRANT DELETE, INSERT, SELECT, UPDATE ON TABLE "public"."auth_users" TO "okkhor_app";

REVOKE ALL ON TABLE "public"."auth_users" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."auth_users" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."auth_users" TO "service_role";

GRANT DELETE, INSERT, SELECT, UPDATE ON TABLE "public"."auth_verification_codes" TO "okkhor_app";

REVOKE ALL ON TABLE "public"."auth_verification_codes" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."auth_verification_codes" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."auth_verification_codes" TO "service_role";

GRANT DELETE, INSERT, SELECT, UPDATE ON TABLE "public"."community_replies" TO "okkhor_app";

REVOKE ALL ON TABLE "public"."community_replies" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."community_replies" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."community_replies" TO "service_role";

GRANT DELETE, INSERT, SELECT, UPDATE ON TABLE "public"."community_reports" TO "okkhor_app";

REVOKE ALL ON TABLE "public"."community_reports" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."community_reports" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."community_reports" TO "service_role";

GRANT DELETE, INSERT, SELECT, UPDATE ON TABLE "public"."community_thread_saves" TO "okkhor_app";

REVOKE ALL ON TABLE "public"."community_thread_saves" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."community_thread_saves" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."community_thread_saves" TO "service_role";

GRANT DELETE, INSERT, SELECT, UPDATE ON TABLE "public"."community_thread_votes" TO "okkhor_app";

REVOKE ALL ON TABLE "public"."community_thread_votes" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."community_thread_votes" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."community_thread_votes" TO "service_role";

GRANT DELETE, INSERT, SELECT, UPDATE ON TABLE "public"."community_threads" TO "okkhor_app";

REVOKE ALL ON TABLE "public"."community_threads" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."community_threads" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."community_threads" TO "service_role";

GRANT DELETE, INSERT, SELECT, UPDATE ON TABLE "public"."content_items" TO "okkhor_app";

REVOKE ALL ON TABLE "public"."content_items" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."content_items" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."content_items" TO "service_role";

GRANT DELETE, INSERT, SELECT, UPDATE ON TABLE "public"."curriculum_units" TO "okkhor_app";

REVOKE ALL ON TABLE "public"."curriculum_units" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."curriculum_units" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."curriculum_units" TO "service_role";

GRANT DELETE, INSERT, SELECT, UPDATE ON TABLE "public"."episode_caption_tracks" TO "okkhor_app";

REVOKE ALL ON TABLE "public"."episode_caption_tracks" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."episode_caption_tracks" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."episode_caption_tracks" TO "service_role";

GRANT DELETE, INSERT, SELECT, UPDATE ON TABLE "public"."episode_publishers" TO "okkhor_app";

REVOKE ALL ON TABLE "public"."episode_publishers" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."episode_publishers" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."episode_publishers" TO "service_role";

GRANT DELETE, INSERT, SELECT, UPDATE ON TABLE "public"."episodes" TO "okkhor_app";

REVOKE ALL ON TABLE "public"."episodes" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."episodes" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."episodes" TO "service_role";

GRANT DELETE, INSERT, SELECT, UPDATE ON TABLE "public"."feedback_submissions" TO "okkhor_app";

REVOKE ALL ON TABLE "public"."feedback_submissions" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."feedback_submissions" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."feedback_submissions" TO "service_role";

GRANT DELETE, INSERT, SELECT, UPDATE ON TABLE "public"."institutional_inquiries" TO "okkhor_app";

REVOKE ALL ON TABLE "public"."institutional_inquiries" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."institutional_inquiries" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."institutional_inquiries" TO "service_role";

GRANT DELETE, INSERT, SELECT, UPDATE ON TABLE "public"."journal_club_sessions" TO "okkhor_app";

REVOKE ALL ON TABLE "public"."journal_club_sessions" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."journal_club_sessions" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."journal_club_sessions" TO "service_role";

REVOKE ALL ON TABLE "public"."maintenance_reports" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."maintenance_reports" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."maintenance_reports" TO "service_role";

GRANT DELETE, INSERT, SELECT, UPDATE ON TABLE "public"."media_assets" TO "okkhor_app";

REVOKE ALL ON TABLE "public"."media_assets" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."media_assets" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."media_assets" TO "service_role";

GRANT DELETE, INSERT, SELECT, UPDATE ON TABLE "public"."media_batches" TO "okkhor_app";

REVOKE ALL ON TABLE "public"."media_batches" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."media_batches" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."media_batches" TO "service_role";

GRANT DELETE, INSERT, SELECT, UPDATE ON TABLE "public"."media_transcode_jobs" TO "okkhor_app";

REVOKE ALL ON TABLE "public"."media_transcode_jobs" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."media_transcode_jobs" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."media_transcode_jobs" TO "service_role";

GRANT DELETE, INSERT, SELECT, UPDATE ON TABLE "public"."member_preferences" TO "okkhor_app";

REVOKE ALL ON TABLE "public"."member_preferences" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."member_preferences" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."member_preferences" TO "service_role";

GRANT DELETE, INSERT, SELECT, UPDATE ON TABLE "public"."membership_payments" TO "okkhor_app";

REVOKE ALL ON TABLE "public"."membership_payments" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."membership_payments" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."membership_payments" TO "service_role";

GRANT DELETE, INSERT, SELECT, UPDATE ON TABLE "public"."memberships" TO "okkhor_app";

REVOKE ALL ON TABLE "public"."memberships" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."memberships" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."memberships" TO "service_role";

GRANT DELETE, INSERT, SELECT, UPDATE ON TABLE "public"."notifications" TO "okkhor_app";

REVOKE ALL ON TABLE "public"."notifications" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."notifications" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."notifications" TO "service_role";

GRANT DELETE, INSERT, SELECT, UPDATE ON TABLE "public"."operational_calendar_actions" TO "okkhor_app";

REVOKE ALL ON TABLE "public"."operational_calendar_actions" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."operational_calendar_actions" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."operational_calendar_actions" TO "service_role";

GRANT DELETE, INSERT, SELECT, UPDATE ON TABLE "public"."operational_calendar_events" TO "okkhor_app";

REVOKE ALL ON TABLE "public"."operational_calendar_events" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."operational_calendar_events" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."operational_calendar_events" TO "service_role";

GRANT DELETE, INSERT, SELECT, UPDATE ON TABLE "public"."outbox_events" TO "okkhor_app";

REVOKE ALL ON TABLE "public"."outbox_events" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."outbox_events" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."outbox_events" TO "service_role";

GRANT DELETE, INSERT, SELECT, UPDATE ON TABLE "public"."playback_streams" TO "okkhor_app";

REVOKE ALL ON TABLE "public"."playback_streams" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."playback_streams" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."playback_streams" TO "service_role";

GRANT DELETE, INSERT, SELECT, UPDATE ON TABLE "public"."revenue_entries" TO "okkhor_app";

REVOKE ALL ON TABLE "public"."revenue_entries" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."revenue_entries" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."revenue_entries" TO "service_role";

GRANT DELETE, INSERT, SELECT, UPDATE ON TABLE "public"."saved_items" TO "okkhor_app";

REVOKE ALL ON TABLE "public"."saved_items" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."saved_items" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."saved_items" TO "service_role";

GRANT DELETE, INSERT, SELECT, UPDATE ON TABLE "public"."scholar_verifications" TO "okkhor_app";

REVOKE ALL ON TABLE "public"."scholar_verifications" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."scholar_verifications" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."scholar_verifications" TO "service_role";

GRANT DELETE, INSERT, SELECT, UPDATE ON TABLE "public"."scholar_waitlist" TO "okkhor_app";

REVOKE ALL ON TABLE "public"."scholar_waitlist" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."scholar_waitlist" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."scholar_waitlist" TO "service_role";

GRANT DELETE, INSERT, SELECT, UPDATE ON TABLE "public"."session_rsvps" TO "okkhor_app";

REVOKE ALL ON TABLE "public"."session_rsvps" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."session_rsvps" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."session_rsvps" TO "service_role";

GRANT DELETE, INSERT, SELECT, UPDATE ON TABLE "public"."video_productions" TO "okkhor_app";

REVOKE ALL ON TABLE "public"."video_productions" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."video_productions" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."video_productions" TO "service_role";

GRANT DELETE, INSERT, SELECT, UPDATE ON TABLE "public"."watch_progress" TO "okkhor_app";

REVOKE ALL ON TABLE "public"."watch_progress" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."watch_progress" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."watch_progress" TO "service_role";

ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT SELECT, UPDATE, USAGE ON SEQUENCES TO "service_role";

ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT EXECUTE ON FUNCTIONS TO "service_role";

ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLES TO "service_role";

-- pg_cron maintenance jobs. Guarded twice: `pg_extension` (the vanilla CI / self-hosted Postgres has
-- no pg_cron, so the whole block is skipped) and per-job `cron.job` (so the migration is idempotent
-- when the jobs already exist on a Supabase instance).
DO $cron_jobs$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    IF NOT EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'okkhor-index-usage-weekly') THEN
      PERFORM cron.schedule_in_database('okkhor-index-usage-weekly', '0 19 * * 0', $job$
          INSERT INTO public.maintenance_reports (job, payload)
          SELECT 'index_usage', jsonb_agg(x)
          FROM (
            SELECT schemaname, relname AS table_name, indexrelname AS index_name,
                   idx_scan, pg_relation_size(indexrelid) AS size_bytes
            FROM pg_stat_user_indexes
            WHERE schemaname = 'public'
            ORDER BY pg_relation_size(indexrelid) DESC
            LIMIT 50
          ) x;
        $job$, 'postgres', NULL, true);
    END IF;

    IF NOT EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'okkhor-outbox-prune') THEN
      PERFORM cron.schedule_in_database('okkhor-outbox-prune', '15 18 * * *', $job$
          DELETE FROM public.outbox_events
          WHERE status = 'published'
            AND updated_at < now() - interval '30 days';
        $job$, 'postgres', NULL, true);
    END IF;

    IF NOT EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'okkhor-vacuum-analyze-nightly') THEN
      PERFORM cron.schedule_in_database('okkhor-vacuum-analyze-nightly', '30 18 * * *', $job$
          VACUUM (ANALYZE) public.watch_progress, public.notifications, public.analytics_events, public.auth_sessions, public.community_threads, public.community_replies, public.media_transcode_jobs, public.saved_items
        $job$, 'postgres', NULL, true);
    END IF;
  END IF;
END
$cron_jobs$;

