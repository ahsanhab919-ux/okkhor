exports.up = (pgm) => {
  pgm.sql(`
    ALTER TABLE public.content_items
      ADD COLUMN paper_doi text,
      ADD COLUMN paper_authors text[] NOT NULL DEFAULT '{}',
      ADD COLUMN paper_venue text,
      ADD COLUMN paper_year smallint CHECK (paper_year BETWEEN 1 AND 9999),
      ADD COLUMN paper_publication_status text,
      ADD COLUMN paper_pdf_asset_id text REFERENCES public.media_assets(id),
      ADD COLUMN paper_pdf_redistribution_allowed boolean NOT NULL DEFAULT false,
      ADD CONSTRAINT content_items_paper_pdf_rights_check
        CHECK (paper_pdf_asset_id IS NULL OR paper_pdf_redistribution_allowed);

    ALTER TABLE public.episodes
      ADD COLUMN discipline text,
      ADD COLUMN notes_en text,
      ADD COLUMN notes_bn text,
      ADD COLUMN editorial_brief text,
      ADD COLUMN cover_asset_id text REFERENCES public.media_assets(id),
      ADD COLUMN reviewed_at timestamptz,
      ADD COLUMN review_note text,
      ADD CONSTRAINT episodes_published_editorial_check CHECK (status <> 'published' OR (
        nullif(btrim(discipline), '') IS NOT NULL
        AND nullif(btrim(notes_en), '') IS NOT NULL
        AND nullif(btrim(notes_bn), '') IS NOT NULL
        AND reviewed_at IS NOT NULL
      ));

    CREATE TABLE public.episode_caption_tracks (
      episode_id uuid NOT NULL REFERENCES public.episodes(id) ON DELETE CASCADE,
      language text NOT NULL CHECK (language IN ('bn', 'en')),
      asset_id text REFERENCES public.media_assets(id),
      provider_reference text CHECK (btrim(provider_reference) <> ''),
      PRIMARY KEY (episode_id, language),
      CHECK ((asset_id IS NOT NULL) <> (provider_reference IS NOT NULL))
    );

    CREATE TABLE public.episode_publishers (
      user_id text PRIMARY KEY REFERENCES public.auth_users(id) ON DELETE CASCADE,
      granted_by text NOT NULL REFERENCES public.auth_users(id),
      granted_at timestamptz NOT NULL DEFAULT now()
    );

    ALTER TABLE public.membership_payments
      ADD COLUMN access_days integer CHECK (access_days > 0),
      ADD COLUMN access_applied_at timestamptz,
      ADD CONSTRAINT membership_payments_confirmed_term_check
        CHECK (status NOT IN ('confirmed', 'refunded') OR access_days IS NOT NULL),
      ADD CONSTRAINT membership_payments_applied_check CHECK (access_applied_at IS NULL OR (
        status IN ('confirmed', 'refunded') AND access_applied_at >= confirmed_at
      ));

    CREATE TABLE public.scholar_waitlist (
      email text PRIMARY KEY CHECK (
        length(email) <= 254 AND email = lower(btrim(email))
        AND email ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
      ),
      joined_at timestamptz NOT NULL DEFAULT now()
    );

    CREATE INDEX episodes_research_item_id_idx ON public.episodes (research_item_id);
    CREATE INDEX episodes_approved_by_idx ON public.episodes (approved_by);
    CREATE INDEX episodes_cover_asset_id_idx ON public.episodes (cover_asset_id);
    CREATE INDEX episodes_published_catalog_idx ON public.episodes (published_at DESC, id DESC)
      WHERE status = 'published';
    CREATE INDEX content_items_paper_pdf_asset_id_idx ON public.content_items (paper_pdf_asset_id);
    CREATE INDEX episode_caption_tracks_asset_id_idx ON public.episode_caption_tracks (asset_id);
    CREATE INDEX episode_publishers_granted_by_idx ON public.episode_publishers (granted_by);
    CREATE INDEX membership_payments_user_id_idx ON public.membership_payments (user_id);
    CREATE INDEX watch_progress_episode_id_idx ON public.watch_progress (episode_id);
    CREATE INDEX watch_progress_resume_idx ON public.watch_progress (user_id, updated_at DESC)
      WHERE completed_at IS NULL;

    ALTER TABLE public.episode_caption_tracks ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.episode_publishers ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.scholar_waitlist ENABLE ROW LEVEL SECURITY;
    REVOKE ALL ON public.episode_caption_tracks, public.episode_publishers, public.scholar_waitlist FROM PUBLIC;

    DO $$
    DECLARE browser_role text;
    BEGIN
      FOR browser_role IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated') LOOP
        EXECUTE format('REVOKE ALL ON public.episode_caption_tracks, public.episode_publishers, public.scholar_waitlist FROM %I', browser_role);
      END LOOP;
    END $$;
  `);
};

exports.down = (pgm) => {
  pgm.sql(`
    DROP TABLE public.scholar_waitlist, public.episode_publishers, public.episode_caption_tracks;
    DROP INDEX public.watch_progress_resume_idx, public.watch_progress_episode_id_idx,
      public.membership_payments_user_id_idx, public.episodes_published_catalog_idx,
      public.episodes_research_item_id_idx, public.episodes_approved_by_idx;
    ALTER TABLE public.membership_payments
      DROP CONSTRAINT membership_payments_applied_check,
      DROP CONSTRAINT membership_payments_confirmed_term_check,
      DROP COLUMN access_applied_at,
      DROP COLUMN access_days;
    ALTER TABLE public.episodes
      DROP CONSTRAINT episodes_published_editorial_check,
      DROP COLUMN review_note,
      DROP COLUMN reviewed_at,
      DROP COLUMN cover_asset_id,
      DROP COLUMN editorial_brief,
      DROP COLUMN notes_bn,
      DROP COLUMN notes_en,
      DROP COLUMN discipline;
    ALTER TABLE public.content_items
      DROP CONSTRAINT content_items_paper_pdf_rights_check,
      DROP COLUMN paper_pdf_redistribution_allowed,
      DROP COLUMN paper_pdf_asset_id,
      DROP COLUMN paper_publication_status,
      DROP COLUMN paper_year,
      DROP COLUMN paper_venue,
      DROP COLUMN paper_authors,
      DROP COLUMN paper_doi;
  `);
};
