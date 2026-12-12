import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export type SupabaseServerClientResult =
  | { configured: true; client: SupabaseClient }
  | { configured: false; client: null };

/**
 * Server-only Supabase client. Repositories stay on `pg`; this helper is the official
 * client for server code that needs the Supabase API. It never falls back to a
 * publishable or anon key, and it does not persist a browser session.
 */
export function getSupabaseServerClient(): SupabaseServerClientResult {
  const url = process.env.SUPABASE_URL?.trim();
  const secret = process.env.SUPABASE_SECRET_KEY?.trim();

  if (!url || !secret) {
    return { configured: false, client: null };
  }

  return {
    configured: true,
    client: createClient(url, secret, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    }),
  };
}
