-- Complete API-side authorization for the Aurora baseline.
BEGIN;

CREATE POLICY app_users_manager_update ON public.app_users FOR UPDATE
 USING(app.has_role('manager') OR app.has_role('admin'))
 WITH CHECK(app.has_role('manager') OR app.has_role('admin'));

CREATE POLICY activity_media_read ON public.activity_media FOR SELECT
 USING(EXISTS(SELECT 1 FROM public.activities a WHERE a.id=activity_id AND a.participant_id=app.current_user_id())
 OR app.has_role('reviewer') OR app.has_role('director') OR app.has_role('manager') OR app.has_role('admin'));
CREATE POLICY activity_media_insert ON public.activity_media FOR INSERT
 WITH CHECK(uploaded_by=app.current_user_id() AND consent_confirmed=true
 AND EXISTS(SELECT 1 FROM public.activities a WHERE a.id=activity_id AND a.participant_id=app.current_user_id()));

CREATE POLICY monthly_attestations_read ON public.monthly_attestations FOR SELECT
 USING(participant_id=app.current_user_id() OR app.has_role('director') OR app.has_role('manager') OR app.has_role('admin'));
CREATE POLICY monthly_attestations_insert ON public.monthly_attestations FOR INSERT
 WITH CHECK(participant_id=app.current_user_id());

CREATE POLICY membership_policy_read ON public.membership_policy_versions FOR SELECT
 USING(approved_at IS NOT NULL OR app.has_role('manager') OR app.has_role('admin'));
CREATE POLICY membership_policy_manage ON public.membership_policy_versions FOR ALL
 USING(app.has_role('manager') OR app.has_role('admin'))
 WITH CHECK(app.has_role('manager') OR app.has_role('admin'));

CREATE POLICY membership_applications_read ON public.membership_applications FOR SELECT
 USING(applicant_id=app.current_user_id() OR app.has_role('reviewer') OR app.has_role('director')
 OR app.has_role('manager') OR app.has_role('admin'));
CREATE POLICY membership_applications_insert ON public.membership_applications FOR INSERT
 WITH CHECK(applicant_id=app.current_user_id());
CREATE POLICY membership_applications_manager_update ON public.membership_applications FOR UPDATE
 USING(app.has_role('manager') OR app.has_role('admin'))
 WITH CHECK(app.has_role('manager') OR app.has_role('admin'));

CREATE POLICY activity_audit_read ON public.activity_audit_log FOR SELECT
 USING(EXISTS(SELECT 1 FROM public.activities a WHERE a.id=activity_id AND a.participant_id=app.current_user_id())
 OR app.has_role('director') OR app.has_role('manager') OR app.has_role('admin'));

CREATE POLICY identity_verifications_read ON public.identity_verifications FOR SELECT
 USING(user_id=app.current_user_id() OR app.has_role('director') OR app.has_role('manager') OR app.has_role('admin'));

CREATE POLICY volunteer_organizations_read ON public.volunteer_organizations FOR SELECT
 USING(user_id=app.current_user_id() OR public_listing=true AND app.has_role('member')
 OR app.has_role('director') OR app.has_role('manager') OR app.has_role('admin'));
CREATE POLICY volunteer_organizations_owner_write ON public.volunteer_organizations FOR ALL
 USING(user_id=app.current_user_id()) WITH CHECK(user_id=app.current_user_id());

CREATE POLICY forum_replies_update ON public.forum_replies FOR UPDATE
 USING(author_id=app.current_user_id() OR app.has_role('manager') OR app.has_role('admin'))
 WITH CHECK(author_id=app.current_user_id() OR app.has_role('manager') OR app.has_role('admin'));

CREATE POLICY event_media_read ON public.event_media FOR SELECT
 USING((consent_confirmed AND EXISTS(SELECT 1 FROM public.events e WHERE e.id=event_id AND e.visibility='public' AND e.status IN ('published','completed')))
 OR app.has_role('member') OR app.has_role('director') OR app.has_role('manager') OR app.has_role('admin'));
CREATE POLICY event_media_manage ON public.event_media FOR ALL
 USING(app.has_role('manager') OR app.has_role('admin'))
 WITH CHECK(app.has_role('manager') OR app.has_role('admin'));

CREATE POLICY web_conferences_read ON public.web_conferences FOR SELECT
 USING((visibility='members' AND app.has_role('member')) OR (visibility='directors' AND app.has_role('director'))
 OR (visibility='manager' AND (app.has_role('manager') OR app.has_role('admin'))));
CREATE POLICY web_conferences_manage ON public.web_conferences FOR ALL
 USING(app.has_role('manager') OR app.has_role('admin'))
 WITH CHECK(app.has_role('manager') OR app.has_role('admin'));

CREATE POLICY meeting_notes_manage ON public.meeting_notes FOR ALL
 USING(app.has_role('manager') OR app.has_role('admin'))
 WITH CHECK(app.has_role('manager') OR app.has_role('admin'));

CREATE POLICY admin_audit_read ON public.admin_audit_log FOR SELECT
 USING(app.has_role('director') OR app.has_role('manager') OR app.has_role('admin'));

-- The migration principal owns the schema and need not administer login
-- roles. Refuse an unsafe bootstrap role instead of trying to alter it.
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='cw_api' AND (rolsuper OR rolbypassrls))
     OR pg_has_role('cw_api', current_user, 'MEMBER') THEN
    RAISE EXCEPTION 'cw_api must be separate from the migration principal and subject to RLS';
  END IF;
END
$$;
COMMIT;
