-- Complete authorization policies for collaboration, meeting operations and moderation.
BEGIN;

DROP POLICY IF EXISTS meeting_notes_manage ON public.meeting_notes;
CREATE POLICY meeting_notes_manage ON public.meeting_notes FOR ALL
  USING(app.has_role('manager') OR app.has_role('admin'))
  WITH CHECK(app.has_role('manager') OR app.has_role('admin'));

DROP POLICY IF EXISTS web_conferences_read ON public.web_conferences;
CREATE POLICY web_conferences_read ON public.web_conferences FOR SELECT
  USING((visibility='members' AND app.has_role('member'))
     OR (visibility='directors' AND app.has_role('director'))
     OR (visibility='manager' AND (app.has_role('manager') OR app.has_role('admin'))));
DROP POLICY IF EXISTS web_conferences_manage ON public.web_conferences;
CREATE POLICY web_conferences_manage ON public.web_conferences FOR ALL
  USING(app.has_role('manager') OR app.has_role('admin'))
  WITH CHECK(app.has_role('manager') OR app.has_role('admin'));

DROP POLICY IF EXISTS forum_posts_moderate ON public.forum_posts;
CREATE POLICY forum_posts_moderate ON public.forum_posts FOR UPDATE
  USING(app.has_role('manager') OR app.has_role('admin'))
  WITH CHECK(app.has_role('manager') OR app.has_role('admin'));
DROP POLICY IF EXISTS forum_replies_moderate ON public.forum_replies;
CREATE POLICY forum_replies_moderate ON public.forum_replies FOR UPDATE
  USING(app.has_role('manager') OR app.has_role('admin'))
  WITH CHECK(app.has_role('manager') OR app.has_role('admin'));

DROP POLICY IF EXISTS organizations_manager_manage ON public.organizations;
CREATE POLICY organizations_manager_manage ON public.organizations FOR ALL
  USING(app.has_role('manager') OR app.has_role('admin'))
  WITH CHECK(app.has_role('manager') OR app.has_role('admin'));

DROP POLICY IF EXISTS membership_applications_owner_read ON public.membership_applications;
CREATE POLICY membership_applications_owner_read ON public.membership_applications FOR SELECT
  USING(applicant_id=app.current_user_id() OR app.has_role('director') OR app.has_role('manager') OR app.has_role('admin'));
DROP POLICY IF EXISTS membership_applications_owner_insert ON public.membership_applications;
CREATE POLICY membership_applications_owner_insert ON public.membership_applications FOR INSERT
  WITH CHECK(applicant_id=app.current_user_id() AND status IN ('draft','submitted'));
DROP POLICY IF EXISTS membership_applications_manager_update ON public.membership_applications;
CREATE POLICY membership_applications_manager_update ON public.membership_applications FOR UPDATE
  USING(app.has_role('manager') OR app.has_role('admin'))
  WITH CHECK(app.has_role('manager') OR app.has_role('admin'));

-- Role grants remain a privileged workflow; no client-facing role mutation policy exists.
GRANT SELECT,INSERT,UPDATE ON public.meeting_notes,public.web_conferences,public.forum_replies,
  public.membership_applications,public.organizations TO cw_api;
GRANT USAGE,SELECT ON ALL SEQUENCES IN SCHEMA public TO cw_api;

COMMIT;
