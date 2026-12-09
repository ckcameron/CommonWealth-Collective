-- Capture consequential administrative changes in a separate append-only audit log.
BEGIN;

CREATE FUNCTION public.audit_admin_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  before_json jsonb;
  after_json jsonb;
  target_key text;
  action_name text;
BEGIN
  before_json := CASE WHEN TG_OP IN ('UPDATE','DELETE') THEN to_jsonb(OLD) ELSE NULL END;
  after_json := CASE WHEN TG_OP IN ('INSERT','UPDATE') THEN to_jsonb(NEW) ELSE NULL END;
  target_key := COALESCE(after_json ->> 'id', before_json ->> 'id',
                         after_json ->> 'user_id', before_json ->> 'user_id');
  action_name := lower(TG_OP);
  INSERT INTO public.admin_audit_log(actor_id,action,target_table,target_id,before_state,after_state)
  VALUES (auth.uid(), action_name, TG_TABLE_NAME, target_key, before_json, after_json);
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.audit_admin_change() FROM PUBLIC;

CREATE TRIGGER audit_volunteer_profile
AFTER INSERT OR UPDATE OR DELETE ON public.volunteer_profiles
FOR EACH ROW EXECUTE FUNCTION public.audit_admin_change();
CREATE TRIGGER audit_private_contact
AFTER INSERT OR UPDATE OR DELETE ON public.volunteer_contact_private
FOR EACH ROW EXECUTE FUNCTION public.audit_admin_change();
CREATE TRIGGER audit_qualifying_ledger
AFTER INSERT ON public.membership_qualifying_ledger
FOR EACH ROW EXECUTE FUNCTION public.audit_admin_change();
CREATE TRIGGER audit_forum_posts
AFTER INSERT OR UPDATE OR DELETE ON public.forum_posts
FOR EACH ROW EXECUTE FUNCTION public.audit_admin_change();
CREATE TRIGGER audit_forum_replies
AFTER INSERT OR UPDATE OR DELETE ON public.forum_replies
FOR EACH ROW EXECUTE FUNCTION public.audit_admin_change();
CREATE TRIGGER audit_announcements
AFTER INSERT OR UPDATE OR DELETE ON public.announcements
FOR EACH ROW EXECUTE FUNCTION public.audit_admin_change();
CREATE TRIGGER audit_events
AFTER INSERT OR UPDATE OR DELETE ON public.events
FOR EACH ROW EXECUTE FUNCTION public.audit_admin_change();
CREATE TRIGGER audit_meeting_notes
AFTER INSERT OR UPDATE OR DELETE ON public.meeting_notes
FOR EACH ROW EXECUTE FUNCTION public.audit_admin_change();
CREATE TRIGGER audit_web_conferences
AFTER INSERT OR UPDATE OR DELETE ON public.web_conferences
FOR EACH ROW EXECUTE FUNCTION public.audit_admin_change();

COMMIT;
