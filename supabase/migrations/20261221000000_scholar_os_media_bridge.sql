-- Phase 1 -> Phase 2 Scholar OS Media & Reference Asset Infrastructure Bridge
-- Additive, idempotent, forward-only: zero breaking changes to Phase 1 Watch or Episodes.
-- Supports:
--   1. Unified episode playback sources: native R2 HLS (`r2_hls`), privacy-enhanced YouTube
--      embeds (`youtube_embed`), and optional Cloudflare Stream previews/live (`cloudflare_stream`).
--   2. Scholar ownership attribution (`scholar_owner_id`) for Phase 2 revenue-share payouts.
--   3. Downloadable episode reference assets (`episode_reference_assets`) stored under
--      `assets/<episodeId>/<assetId>/<filename>` in R2 and delivered via `okkhor-media-edge`.

ALTER TABLE public.episodes
  ADD COLUMN IF NOT EXISTS playback_source_type text NOT NULL DEFAULT 'r2_hls',
  ADD COLUMN IF NOT EXISTS youtube_video_id text,
  ADD COLUMN IF NOT EXISTS scholar_owner_id text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'episodes_playback_source_type_check'
  ) THEN
    ALTER TABLE public.episodes
      ADD CONSTRAINT episodes_playback_source_type_check
      CHECK (playback_source_type IN ('r2_hls', 'youtube_embed', 'cloudflare_stream'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_episodes_scholar_owner_id
  ON public.episodes (scholar_owner_id)
  WHERE scholar_owner_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.episode_reference_assets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  episode_id text NOT NULL,
  scholar_owner_id text,
  title text NOT NULL,
  file_name text NOT NULL,
  mime_type text NOT NULL DEFAULT 'application/octet-stream',
  byte_size bigint NOT NULL DEFAULT 0 CHECK (byte_size >= 0),
  r2_object_key text NOT NULL UNIQUE,
  access_level text NOT NULL DEFAULT 'members' CHECK (access_level IN ('free', 'members')),
  download_count integer NOT NULL DEFAULT 0 CHECK (download_count >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_episode_reference_assets_episode_id
  ON public.episode_reference_assets (episode_id);

CREATE INDEX IF NOT EXISTS idx_episode_reference_assets_scholar_owner_id
  ON public.episode_reference_assets (scholar_owner_id)
  WHERE scholar_owner_id IS NOT NULL;

ALTER TABLE public.episode_reference_assets ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.episode_reference_assets FROM anon, authenticated;
