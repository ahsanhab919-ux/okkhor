-- Reject UPDATE, DELETE, and TRUNCATE on the content audit ledger for every role.
--
-- `20261211141000_content_takedown_and_audit.sql` is already applied on QA and only revokes
-- those privileges from `okkhor_app`. The table owner and `service_role` can still rewrite it.
-- A trigger fires for every role, including the owner, as long as it stays enabled.

CREATE OR REPLACE FUNCTION public.reject_content_audit_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  -- `actor_id` is ON DELETE SET NULL. That referential action is a nested update (trigger
  -- depth > 1) which only clears the deleted actor. A direct UPDATE, including one that
  -- nulls `actor_id`, stays at depth 1 and is rejected.
  IF TG_OP = 'UPDATE'
     AND pg_trigger_depth() > 1
     AND NEW.actor_id IS NULL
     AND OLD.actor_id IS DISTINCT FROM NEW.actor_id
     AND OLD.id IS NOT DISTINCT FROM NEW.id
     AND OLD.entity_type IS NOT DISTINCT FROM NEW.entity_type
     AND OLD.entity_id IS NOT DISTINCT FROM NEW.entity_id
     AND OLD.action IS NOT DISTINCT FROM NEW.action
     AND OLD.reason IS NOT DISTINCT FROM NEW.reason
     AND OLD.details IS NOT DISTINCT FROM NEW.details
     AND OLD.created_at IS NOT DISTINCT FROM NEW.created_at
  THEN
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'content_audit_events is append-only'
    USING ERRCODE = '42501';
END;
$$;

-- Every role must be able to enter the trigger so the rejection, not a missing grant, is what they hit.
GRANT EXECUTE ON FUNCTION public.reject_content_audit_mutation() TO PUBLIC;

-- Row triggers do not fire for a zero-row update, so deleting a user with no ledger rows
-- is unaffected. TRUNCATE has no row trigger, so it is rejected at statement level.
CREATE TRIGGER content_audit_events_append_only_row
  BEFORE UPDATE OR DELETE
  ON public.content_audit_events
  FOR EACH ROW
  EXECUTE FUNCTION public.reject_content_audit_mutation();

CREATE TRIGGER content_audit_events_append_only_truncate
  BEFORE TRUNCATE
  ON public.content_audit_events
  FOR EACH STATEMENT
  EXECUTE FUNCTION public.reject_content_audit_mutation();
