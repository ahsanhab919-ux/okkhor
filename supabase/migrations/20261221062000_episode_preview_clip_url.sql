-- Additive preview clip URL column for desktop hover & mobile swipe previews (Cloudflare Stream / R2)
ALTER TABLE public.episodes
  ADD COLUMN IF NOT EXISTS preview_clip_url text;
