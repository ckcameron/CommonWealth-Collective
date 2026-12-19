-- Run only on a freshly bootstrapped, disposable database. The test principal
-- must be able to seed tables and SET ROLE cw_api. No test data is committed.
BEGIN;
SET LOCAL plpgsql.check_asserts = on;
DO $$
BEGIN
  ASSERT NOT EXISTS (SELECT FROM public.app_users), 'expected an empty test database';
END $$;

INSERT INTO public.app_users(id,cognito_sub,display_name) VALUES
  ('00000000-0000-0000-0000-000000000001','test-member','Member'),
  ('00000000-0000-0000-0000-000000000002','test-reviewer','Reviewer');
INSERT INTO public.member_roles(user_id,role)
  SELECT id,'member' FROM public.app_users WHERE cognito_sub='test-member';
INSERT INTO public.organizations(name) VALUES ('Community garden');
INSERT INTO public.events(title,description,starts_at,ends_at,visibility,status)
  SELECT status,'Test',now(),now()+interval '1 hour',audience,status
  FROM (VALUES ('public','published'), ('public','completed'), ('public','draft'),
               ('members','published'), ('public','cancelled')) AS e(audience,status);
INSERT INTO public.announcements(title,body,published,publish_at,expires_at,created_by)
  SELECT title,'Test',published,starts,expires,'00000000-0000-0000-0000-000000000002'
  FROM (VALUES ('visible',true,now(),NULL), ('expired',true,NULL,now()),
               ('future',true,now()+interval '1 day',NULL), ('draft',false,NULL,NULL))
       AS a(title,published,starts,expires);

SET LOCAL ROLE cw_api;
DO $$
DECLARE
  uid uuid;
  activity uuid;
BEGIN
  ASSERT current_user = 'cw_api' AND row_security_active('public.app_users');
  ASSERT (SELECT count(*)=2 AND bool_and(visibility='public' AND status IN ('published','completed'))
          FROM public.events), 'public events';
  ASSERT (SELECT count(*)=1 AND min(title)='visible' FROM public.announcements), 'publication window';
  ASSERT NOT EXISTS (SELECT FROM public.app_users);
  ASSERT NOT EXISTS (SELECT FROM public.forum_categories);

  PERFORM set_config('app.cognito_sub','test-member',true);
  SELECT id INTO STRICT uid FROM public.app_users;
  PERFORM set_config('app.user_id',uid::text,true);
  ASSERT app.has_role('member');
  FOR i IN 1..2 LOOP
    INSERT INTO public.volunteer_profiles(user_id,biography,interests,skills_offered,profile_visibility)
      VALUES(uid,'Version '||i,ARRAY['food'],ARRAY['gardening'],'private')
      ON CONFLICT(user_id) DO UPDATE SET biography=excluded.biography;
    INSERT INTO public.volunteer_contact_private(user_id,contact_email)
      VALUES(uid,'test'||i||'@example.org')
      ON CONFLICT(user_id) DO UPDATE SET contact_email=excluded.contact_email;
    INSERT INTO public.volunteer_organizations(user_id,organization_id,public_listing)
      SELECT uid,id,false FROM public.organizations WHERE is_active
      ON CONFLICT(user_id,organization_id) DO NOTHING;
  END LOOP;
  ASSERT (SELECT biography='Version 2' FROM public.volunteer_profiles);
  ASSERT (SELECT contact_email='test2@example.org' FROM public.volunteer_contact_private);
  ASSERT (SELECT count(*)=1 FROM public.volunteer_organizations);
  INSERT INTO public.activities(participant_id,category,title,description,started_at,ended_at)
    VALUES(uid,'collective_building','Garden','Planting',now()-interval '1 hour',now())
    RETURNING id INTO activity;
  UPDATE public.activities SET record_status='submitted',participant_attested_at=now(),
    participant_legal_attestation='Synthetic participant declaration for database integration tests.'
    WHERE id=activity AND participant_id=uid AND record_status='draft';
  ASSERT (SELECT duration_minutes=60 AND record_status='submitted' FROM public.activities);
  INSERT INTO public.forum_posts(category_id,author_id,title,body)
    SELECT id,uid,'Garden','Planting' FROM public.forum_categories WHERE slug='events';
  ASSERT (SELECT count(*)=1 FROM public.forum_posts);
END $$;

RESET ROLE;
INSERT INTO public.activity_verifications(activity_id,verifier_id,outcome,verified_minutes,created_at)
  SELECT id,'00000000-0000-0000-0000-000000000002',outcome,minutes,reviewed
  FROM public.activities CROSS JOIN (VALUES
    ('confirmed',60,now()-interval '1 hour'), ('partially_confirmed',30,now())
  ) AS v(outcome,minutes,reviewed);
SET LOCAL ROLE cw_api;
DO $$
DECLARE
  uid uuid;
BEGIN
  ASSERT (SELECT activity_count=1 AND total_minutes=30 AND collective_building_minutes=30
             AND activities_with_verification=1 FROM public.admin_volunteer_monthly_stats),
          'only latest verification counts';
  PERFORM set_config('app.user_id','',true);
  PERFORM set_config('app.cognito_sub','first-login',true);
  ASSERT NOT EXISTS (SELECT FROM public.app_users);
  INSERT INTO public.app_users(cognito_sub,display_name) VALUES ('first-login','New volunteer')
    ON CONFLICT(cognito_sub) DO NOTHING;
  SELECT id INTO STRICT uid FROM public.app_users;
  PERFORM set_config('app.user_id',uid::text,true);
  ASSERT NOT EXISTS (SELECT FROM public.member_roles);
  ASSERT NOT EXISTS (SELECT FROM public.volunteer_profiles);
  ASSERT NOT EXISTS (SELECT FROM public.volunteer_contact_private);
  ASSERT NOT EXISTS (SELECT FROM public.volunteer_organizations);
  ASSERT NOT EXISTS (SELECT FROM public.activities);
  ASSERT (SELECT count(*)=1 FROM public.forum_posts), 'signed-in volunteers may see community events';
  UPDATE public.volunteer_contact_private SET contact_phone='forbidden';
  ASSERT NOT FOUND, 'cross-user contact update';
  BEGIN
    INSERT INTO public.app_users(cognito_sub,display_name) VALUES ('other-sub','Other');
    RAISE EXCEPTION 'foreign Cognito subject inserted';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    INSERT INTO public.member_roles(user_id,role) VALUES(uid,'member');
    RAISE EXCEPTION 'self-granted membership';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;
ROLLBACK;

-- Simulate a public request reusing the pooled connection.
BEGIN;
SET LOCAL plpgsql.check_asserts = on;
SET LOCAL ROLE cw_api;
DO $$
BEGIN
  ASSERT app.current_user_id() IS NULL AND app.current_cognito_sub() IS NULL;
END $$;
ROLLBACK;
