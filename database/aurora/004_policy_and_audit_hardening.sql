-- Tighten event-media consent visibility and cover remaining admin audit paths.
BEGIN;
DROP POLICY IF EXISTS event_media_read ON public.event_media;
CREATE POLICY event_media_read ON public.event_media FOR SELECT
USING(
 (consent_confirmed AND EXISTS(
   SELECT 1 FROM public.events e
   WHERE e.id=event_id AND e.visibility='public' AND e.status IN ('published','completed')
 ))
 OR (consent_confirmed AND (app.has_role('member') OR app.has_role('director')))
 OR app.has_role('manager') OR app.has_role('admin')
);

CREATE POLICY organizations_manager_manage ON public.organizations FOR ALL
USING(app.has_role('manager') OR app.has_role('admin'))
WITH CHECK(app.has_role('manager') OR app.has_role('admin'));

CREATE TRIGGER audit_activities AFTER INSERT OR UPDATE OR DELETE ON public.activities
FOR EACH ROW EXECUTE FUNCTION app.audit_admin_change();
CREATE TRIGGER audit_activity_verifications AFTER INSERT ON public.activity_verifications
FOR EACH ROW EXECUTE FUNCTION app.audit_admin_change();

COMMIT;
