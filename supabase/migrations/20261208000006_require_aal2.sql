-- Require AAL2 for all authenticated access to volunteer, governance, and
-- administration records. These RESTRICTIVE policies combine with each table's
-- existing permissive ownership/role policy, so an AAL1 session cannot access
-- data even if a frontend route is bypassed.
BEGIN;

DO $$
DECLARE table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'app_users','member_roles','activities','activity_media',
    'activity_verifications','monthly_attestations',
    'membership_policy_versions','membership_applications',
    'activity_audit_log','identity_verifications','volunteer_profiles',
    'volunteer_contact_private','volunteer_organizations',
    'membership_qualifying_ledger','forum_categories','forum_posts',
    'forum_replies','meeting_notes','web_conferences','admin_audit_log'
  ]
  LOOP
    EXECUTE format(
      'CREATE POLICY require_aal2_for_authenticated_access ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING ((SELECT auth.jwt() ->> ''aal'') = ''aal2'') WITH CHECK ((SELECT auth.jwt() ->> ''aal'') = ''aal2'')',
      table_name
    );
  END LOOP;
END $$;

COMMIT;
