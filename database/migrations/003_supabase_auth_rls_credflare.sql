-- Supabase Auth integration, Row Level Security, and Credflare case metadata.
-- Apply after 001_initial_schema.sql and 002_append_only_integrity.sql.
BEGIN;

-- Supabase Auth is the identity authority. Keep the local profile as application
-- data, keyed directly to auth.users; never accept an auth subject from a client.
ALTER TABLE public.app_users
  ALTER COLUMN id DROP DEFAULT,
  ADD CONSTRAINT app_users_auth_user_fk
    FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public.app_users DROP COLUMN auth_subject;

CREATE TABLE public.member_roles (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('member', 'reviewer', 'manager', 'director', 'admin')),
  assigned_at timestamptz NOT NULL DEFAULT now(),
  assigned_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  PRIMARY KEY (user_id, role)
);

-- Trusted role lookup. SECURITY DEFINER avoids RLS recursion on member_roles.
CREATE FUNCTION public.has_collective_role(required_role text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.member_roles mr
    WHERE mr.user_id = (SELECT auth.uid())
      AND mr.role = required_role
  );
$$;
REVOKE ALL ON FUNCTION public.has_collective_role(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.has_collective_role(text) TO anon, authenticated;

-- Create a minimal application profile after Supabase Auth signup.
CREATE FUNCTION public.handle_new_auth_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  candidate_name text;
BEGIN
  candidate_name := COALESCE(
    NULLIF(trim(NEW.raw_user_meta_data ->> 'display_name'), ''),
    NULLIF(split_part(COALESCE(NEW.email, ''), '@', 1), ''),
    'New member'
  );
  INSERT INTO public.app_users (id, display_name, email)
  VALUES (NEW.id, left(candidate_name, 120), NEW.email)
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_auth_user();

-- Store only the Credflare case reference and lifecycle state. Do not copy
-- identity documents, selfies, biometric material, or verification URLs here.
CREATE TABLE public.identity_verifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  provider text NOT NULL DEFAULT 'credflare' CHECK (provider = 'credflare'),
  provider_case_id text NOT NULL UNIQUE,
  status text NOT NULL CHECK (status IN ('pending', 'in_progress', 'completed', 'rejected', 'expired', 'unknown')),
  created_at timestamptz NOT NULL DEFAULT now(),
  last_checked_at timestamptz,
  completed_at timestamptz
);
CREATE INDEX identity_verifications_user_created_idx
  ON public.identity_verifications (user_id, created_at DESC);

-- Enable RLS on every application table.
ALTER TABLE public.app_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.member_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activity_media ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activity_verifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.monthly_attestations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.membership_policy_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.membership_applications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activity_audit_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.identity_verifications ENABLE ROW LEVEL SECURITY;

-- Profiles: users can read their own profile and update only display_name.
CREATE POLICY app_users_select_self ON public.app_users
  FOR SELECT TO authenticated USING (id = (SELECT auth.uid()));
CREATE POLICY app_users_update_self ON public.app_users
  FOR UPDATE TO authenticated
  USING (id = (SELECT auth.uid()))
  WITH CHECK (id = (SELECT auth.uid()));

-- Role assignments are visible only to the subject. Mutations are service-side.
CREATE POLICY member_roles_select_self ON public.member_roles
  FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));

-- Active organizations are public directory content. Management is restricted.
CREATE POLICY organizations_read_active ON public.organizations
  FOR SELECT TO anon, authenticated USING (is_active OR public.has_collective_role('admin'));
CREATE POLICY organizations_manage ON public.organizations
  FOR ALL TO authenticated
  USING (public.has_collective_role('admin'))
  WITH CHECK (public.has_collective_role('admin'));

-- Participants own their activity records. Reviewer roles may review records,
-- but cannot impersonate participants when creating participant activity.
CREATE POLICY activities_select_owner_or_reviewer ON public.activities
  FOR SELECT TO authenticated
  USING (
    participant_id = (SELECT auth.uid())
    OR public.has_collective_role('reviewer')
    OR public.has_collective_role('manager')
    OR public.has_collective_role('admin')
  );
CREATE POLICY activities_insert_owner ON public.activities
  FOR INSERT TO authenticated
  WITH CHECK (participant_id = (SELECT auth.uid()));
CREATE POLICY activities_update_owner ON public.activities
  FOR UPDATE TO authenticated
  USING (participant_id = (SELECT auth.uid()))
  WITH CHECK (participant_id = (SELECT auth.uid()));
CREATE POLICY activities_delete_owner_draft ON public.activities
  FOR DELETE TO authenticated
  USING (participant_id = (SELECT auth.uid()) AND record_status = 'draft');

-- Media metadata follows the activity's ownership; storage objects remain
-- private and must be delivered through authorized, short-lived URLs.
CREATE POLICY activity_media_select_owner_or_reviewer ON public.activity_media
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.activities a
      WHERE a.id = activity_id AND (
        a.participant_id = (SELECT auth.uid())
        OR public.has_collective_role('reviewer')
        OR public.has_collective_role('manager')
        OR public.has_collective_role('admin')
      )
    )
  );
CREATE POLICY activity_media_insert_owner ON public.activity_media
  FOR INSERT TO authenticated
  WITH CHECK (
    uploaded_by = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1 FROM public.activities a
      WHERE a.id = activity_id AND a.participant_id = (SELECT auth.uid())
    )
  );
CREATE POLICY activity_media_delete_owner ON public.activity_media
  FOR DELETE TO authenticated
  USING (
    uploaded_by = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1 FROM public.activities a
      WHERE a.id = activity_id AND a.participant_id = (SELECT auth.uid())
    )
  );

-- Only authorized reviewers can add verification records. A participant cannot
-- verify their own work, even if they hold a reviewer role.
CREATE POLICY activity_verifications_select_owner_or_reviewer
  ON public.activity_verifications FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.activities a
      WHERE a.id = activity_id AND a.participant_id = (SELECT auth.uid())
    )
    OR public.has_collective_role('reviewer')
    OR public.has_collective_role('manager')
    OR public.has_collective_role('admin')
  );
CREATE POLICY activity_verifications_insert_reviewer
  ON public.activity_verifications FOR INSERT TO authenticated
  WITH CHECK (
    verifier_id = (SELECT auth.uid())
    AND (
      public.has_collective_role('reviewer')
      OR public.has_collective_role('manager')
      OR public.has_collective_role('admin')
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.activities a
      WHERE a.id = activity_id AND a.participant_id = (SELECT auth.uid())
    )
  );

-- Participant attestations are immutable; RLS grants no update/delete policy.
CREATE POLICY monthly_attestations_select_owner ON public.monthly_attestations
  FOR SELECT TO authenticated USING (participant_id = (SELECT auth.uid()));
CREATE POLICY monthly_attestations_insert_owner ON public.monthly_attestations
  FOR INSERT TO authenticated WITH CHECK (participant_id = (SELECT auth.uid()));

-- Approved policy versions are public; drafts and administration are restricted.
CREATE POLICY membership_policy_read_approved ON public.membership_policy_versions
  FOR SELECT TO anon, authenticated
  USING (approved_at IS NOT NULL OR public.has_collective_role('admin'));
CREATE POLICY membership_policy_manage ON public.membership_policy_versions
  FOR ALL TO authenticated
  USING (public.has_collective_role('admin'))
  WITH CHECK (public.has_collective_role('admin'));

CREATE POLICY membership_applications_select_owner_or_reviewer
  ON public.membership_applications FOR SELECT TO authenticated
  USING (
    applicant_id = (SELECT auth.uid())
    OR public.has_collective_role('reviewer')
    OR public.has_collective_role('manager')
    OR public.has_collective_role('admin')
  );
CREATE POLICY membership_applications_insert_owner
  ON public.membership_applications FOR INSERT TO authenticated
  WITH CHECK (applicant_id = (SELECT auth.uid()) AND status IN ('draft', 'submitted'));
CREATE POLICY membership_applications_update_own_draft
  ON public.membership_applications FOR UPDATE TO authenticated
  USING (applicant_id = (SELECT auth.uid()) AND status = 'draft')
  WITH CHECK (applicant_id = (SELECT auth.uid()) AND status = 'draft');

CREATE POLICY membership_applications_review
  ON public.membership_applications FOR UPDATE TO authenticated
  USING (
    public.has_collective_role('reviewer')
    OR public.has_collective_role('manager')
    OR public.has_collective_role('admin')
  )
  WITH CHECK (
    public.has_collective_role('reviewer')
    OR public.has_collective_role('manager')
    OR public.has_collective_role('admin')
  );

-- Public events and member-only events are separately visible. Only managers
-- and admins publish or modify the schedule.
CREATE POLICY events_read_published ON public.events
  FOR SELECT TO anon, authenticated
  USING (
    status = 'published'
    AND (visibility = 'public' OR (auth.uid() IS NOT NULL AND public.has_collective_role('member')))
  );
CREATE POLICY events_manage ON public.events
  FOR ALL TO authenticated
  USING (public.has_collective_role('manager') OR public.has_collective_role('admin'))
  WITH CHECK (public.has_collective_role('manager') OR public.has_collective_role('admin'));

-- Audit records are read-only to owners/reviewers. Writes are performed by
-- trusted backend transactions, not directly by browser clients.
CREATE POLICY activity_audit_select_owner_or_reviewer ON public.activity_audit_log
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.activities a
      WHERE a.id = activity_id AND a.participant_id = (SELECT auth.uid())
    )
    OR public.has_collective_role('reviewer')
    OR public.has_collective_role('manager')
    OR public.has_collective_role('admin')
  );

-- Verification history is private to the user and privileged reviewers.
CREATE POLICY identity_verifications_select_owner_or_reviewer
  ON public.identity_verifications FOR SELECT TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    OR public.has_collective_role('reviewer')
    OR public.has_collective_role('manager')
    OR public.has_collective_role('admin')
  );

-- Limit profile updates to the one user-editable field. Service-role operations
-- in trusted functions bypass RLS and are not exposed to browsers.
REVOKE UPDATE ON public.app_users FROM authenticated;
GRANT UPDATE (display_name) ON public.app_users TO authenticated;

GRANT SELECT ON public.app_users, public.member_roles, public.organizations,
  public.activities, public.activity_media, public.activity_verifications,
  public.monthly_attestations, public.membership_policy_versions,
  public.membership_applications, public.events, public.activity_audit_log,
  public.identity_verifications TO authenticated;
GRANT SELECT ON public.organizations, public.membership_policy_versions,
  public.events TO anon;
GRANT INSERT, UPDATE, DELETE ON public.organizations, public.activities,
  public.activity_media, public.activity_verifications,
  public.membership_applications, public.events TO authenticated;
GRANT INSERT ON public.monthly_attestations TO authenticated;

COMMIT;
