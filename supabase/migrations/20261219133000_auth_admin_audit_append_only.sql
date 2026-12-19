-- Reject UPDATE, DELETE, and TRUNCATE on the admin auth audit ledger for every role.
--
-- Mirrors `20261212120000_content_audit_append_only.sql`: a trigger fires for every role,
-- including the table owner and `service_role`, as long as it stays enabled.

CREATE OR REPLACE FUNCTION public.reject_auth_admin_audit_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  -- `user_id` is ON DELETE SET NULL. That referential action is a nested update (trigger
  -- depth > 1) which only clears the deleted user reference. A direct UPDATE, including one
  -- that nulls `user_id`, stays at depth 1 and is rejected.
  IF TG_OP = 'UPDATE'
     AND pg_trigger_depth() > 1
     AND NEW.user_id IS NULL
     AND OLD.user_id IS DISTINCT FROM NEW.user_id
     AND OLD.id IS NOT DISTINCT FROM NEW.id
     AND OLD.event IS NOT DISTINCT FROM NEW.event
     AND OLD.ip IS NOT DISTINCT FROM NEW.ip
     AND OLD.user_agent IS NOT DISTINCT FROM NEW.user_agent
     AND OLD.metadata IS NOT DISTINCT FROM NEW.metadata
     AND OLD.created_at IS NOT DISTINCT FROM NEW.created_at
  THEN
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'auth_admin_audit is append-only'
    USING ERRCODE = '42501';
END;
$$;

-- Every role must be able to enter the trigger so the rejection, not a missing grant, is what they hit.
GRANT EXECUTE ON FUNCTION public.reject_auth_admin_audit_mutation() TO PUBLIC;

CREATE TRIGGER auth_admin_audit_append_only_row
  BEFORE UPDATE OR DELETE
  ON public.auth_admin_audit
  FOR EACH ROW
  EXECUTE FUNCTION public.reject_auth_admin_audit_mutation();

CREATE TRIGGER auth_admin_audit_append_only_truncate
  BEFORE TRUNCATE
  ON public.auth_admin_audit
  FOR EACH STATEMENT
  EXECUTE FUNCTION public.reject_auth_admin_audit_mutation();
