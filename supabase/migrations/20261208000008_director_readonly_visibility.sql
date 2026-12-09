-- Directors have board-level read-only visibility across member and operational records.
-- Manager/admin retain the operational write authority defined by prior migrations.
BEGIN;

CREATE POLICY app_users_director_read_all ON public.app_users
FOR SELECT TO authenticated USING (public.has_collective_role('director'));
CREATE POLICY app_users_manager_read_all ON public.app_users
FOR SELECT TO authenticated USING (public.has_collective_role('manager') OR public.has_collective_role('admin'));
CREATE POLICY app_users_manager_update_profiles ON public.app_users
FOR UPDATE TO authenticated
USING (public.has_collective_role('manager') OR public.has_collective_role('admin'))
WITH CHECK (public.has_collective_role('manager') OR public.has_collective_role('admin'));

CREATE POLICY activities_director_read_all ON public.activities
FOR SELECT TO authenticated USING (public.has_collective_role('director'));
CREATE POLICY activity_media_director_read_all ON public.activity_media
FOR SELECT TO authenticated USING (public.has_collective_role('director'));
CREATE POLICY activity_verifications_director_read_all ON public.activity_verifications
FOR SELECT TO authenticated USING (public.has_collective_role('director'));
CREATE POLICY monthly_attestations_director_read_all ON public.monthly_attestations
FOR SELECT TO authenticated USING (public.has_collective_role('director'));
CREATE POLICY membership_applications_director_read_all ON public.membership_applications
FOR SELECT TO authenticated USING (public.has_collective_role('director'));
CREATE POLICY activity_audit_director_read_all ON public.activity_audit_log
FOR SELECT TO authenticated USING (public.has_collective_role('director'));
CREATE POLICY identity_verifications_director_read_all ON public.identity_verifications
FOR SELECT TO authenticated USING (public.has_collective_role('director'));

-- Managers need broad read access to administer profiles, contributions, and
-- membership applications. No director write policies are introduced here.
CREATE POLICY activities_manager_read_all ON public.activities
FOR SELECT TO authenticated USING (public.has_collective_role('manager') OR public.has_collective_role('admin'));
CREATE POLICY monthly_attestations_manager_read_all ON public.monthly_attestations
FOR SELECT TO authenticated USING (public.has_collective_role('manager') OR public.has_collective_role('admin'));
CREATE POLICY membership_applications_manager_read_all ON public.membership_applications
FOR SELECT TO authenticated USING (public.has_collective_role('manager') OR public.has_collective_role('admin'));
CREATE POLICY activity_verifications_manager_read_all ON public.activity_verifications
FOR SELECT TO authenticated USING (public.has_collective_role('manager') OR public.has_collective_role('admin'));
CREATE POLICY identity_verifications_manager_read_all ON public.identity_verifications
FOR SELECT TO authenticated USING (public.has_collective_role('manager') OR public.has_collective_role('admin'));

COMMIT;
