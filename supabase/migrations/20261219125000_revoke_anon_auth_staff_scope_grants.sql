-- Defense-in-depth: match all baseline auth tables by revoking direct table
-- privileges from Supabase's anon and authenticated roles on auth_staff_scope_grants.
REVOKE ALL ON TABLE public.auth_staff_scope_grants FROM anon, authenticated;
