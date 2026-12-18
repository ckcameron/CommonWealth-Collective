-- Extend append-only audit coverage to new operational workflows.
BEGIN;

DROP TRIGGER IF EXISTS audit_site_tickets ON public.site_tickets;
CREATE TRIGGER audit_site_tickets AFTER INSERT OR UPDATE ON public.site_tickets
  FOR EACH ROW EXECUTE FUNCTION app.audit_admin_change();

DROP TRIGGER IF EXISTS audit_organization_settings ON public.organization_settings;
CREATE TRIGGER audit_organization_settings AFTER INSERT OR UPDATE ON public.organization_settings
  FOR EACH ROW EXECUTE FUNCTION app.audit_admin_change();

DROP TRIGGER IF EXISTS audit_monthly_certifications ON public.monthly_volunteer_certifications;
CREATE TRIGGER audit_monthly_certifications AFTER INSERT ON public.monthly_volunteer_certifications
  FOR EACH ROW EXECUTE FUNCTION app.audit_admin_change();

DROP TRIGGER IF EXISTS audit_membership_applications ON public.membership_applications;
CREATE TRIGGER audit_membership_applications AFTER INSERT OR UPDATE ON public.membership_applications
  FOR EACH ROW EXECUTE FUNCTION app.audit_admin_change();

DROP TRIGGER IF EXISTS audit_forum_replies ON public.forum_replies;
CREATE TRIGGER audit_forum_replies AFTER INSERT OR UPDATE ON public.forum_replies
  FOR EACH ROW EXECUTE FUNCTION app.audit_admin_change();

DROP TRIGGER IF EXISTS audit_meeting_notes ON public.meeting_notes;
CREATE TRIGGER audit_meeting_notes AFTER INSERT OR UPDATE ON public.meeting_notes
  FOR EACH ROW EXECUTE FUNCTION app.audit_admin_change();

DROP TRIGGER IF EXISTS audit_web_conferences ON public.web_conferences;
CREATE TRIGGER audit_web_conferences AFTER INSERT OR UPDATE ON public.web_conferences
  FOR EACH ROW EXECUTE FUNCTION app.audit_admin_change();

COMMIT;
