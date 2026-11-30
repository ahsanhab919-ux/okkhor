// The initial phase-one tables were bootstrapped on the first hosted project.
exports.up = (pgm) => {
  pgm.sql(`
    CREATE TABLE public.episodes (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      research_item_id text NOT NULL REFERENCES public.content_items(id),
      title text NOT NULL CHECK (btrim(title) <> ''),
      narration_language text NOT NULL CHECK (narration_language IN ('bn', 'en')),
      video_provider text,
      video_reference text,
      duration_seconds integer CHECK (duration_seconds > 0),
      access_level text NOT NULL DEFAULT 'free' CHECK (access_level IN ('free', 'members_only')),
      status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'submitted', 'under_review', 'changes_requested', 'published')),
      approved_by text REFERENCES public.auth_users(id),
      published_at timestamptz,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now(),
      CHECK (status <> 'published' OR (
        nullif(btrim(video_provider), '') IS NOT NULL AND nullif(btrim(video_reference), '') IS NOT NULL
        AND duration_seconds IS NOT NULL AND approved_by IS NOT NULL AND published_at IS NOT NULL
      ))
    );

    CREATE TABLE public.memberships (
      user_id text PRIMARY KEY REFERENCES public.auth_users(id) ON DELETE CASCADE,
      access_starts_at timestamptz NOT NULL,
      access_ends_at timestamptz NOT NULL,
      revoked_at timestamptz,
      updated_at timestamptz NOT NULL DEFAULT now(),
      CHECK (access_ends_at > access_starts_at)
    );

    CREATE TABLE public.membership_payments (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id text NOT NULL REFERENCES public.auth_users(id),
      provider text NOT NULL CHECK (btrim(provider) <> ''),
      provider_reference text,
      amount_minor bigint NOT NULL CHECK (amount_minor > 0),
      currency text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
      status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'confirmed', 'failed', 'cancelled', 'refunded')),
      confirmed_at timestamptz,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now(),
      UNIQUE (provider, provider_reference),
      CHECK (status NOT IN ('confirmed', 'refunded') OR (
        nullif(btrim(provider_reference), '') IS NOT NULL AND confirmed_at IS NOT NULL
      ))
    );

    CREATE TABLE public.watch_progress (
      user_id text NOT NULL REFERENCES public.auth_users(id) ON DELETE CASCADE,
      episode_id uuid NOT NULL REFERENCES public.episodes(id) ON DELETE CASCADE,
      position_seconds integer NOT NULL DEFAULT 0 CHECK (position_seconds >= 0),
      completed_at timestamptz,
      updated_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (user_id, episode_id)
    );

    ALTER TABLE public.episodes ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.memberships ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.membership_payments ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.watch_progress ENABLE ROW LEVEL SECURITY;
    REVOKE ALL ON public.episodes, public.memberships, public.membership_payments, public.watch_progress FROM PUBLIC;

    DO $$
    DECLARE browser_role text;
    BEGIN
      FOR browser_role IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated') LOOP
        EXECUTE format('REVOKE ALL ON public.episodes, public.memberships, public.membership_payments, public.watch_progress FROM %I', browser_role);
      END LOOP;
    END $$;
  `);
};

exports.down = (pgm) => {
  pgm.sql(`
    DROP TABLE public.watch_progress;
    DROP TABLE public.membership_payments;
    DROP TABLE public.memberships;
    DROP TABLE public.episodes;
  `);
};
