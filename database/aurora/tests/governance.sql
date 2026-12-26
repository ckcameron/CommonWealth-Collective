-- Synthetic governance authorization regression tests; never run on a production database.
-- Requires an empty migrated database and a test principal able to seed fixtures and SET ROLE cw_api.
-- Everything is rolled back, including privileged changes and generated audit rows.
BEGIN;
SET LOCAL plpgsql.check_asserts=on;

DO $cw_seed$ BEGIN
IF EXISTS(SELECT FROM public.app_users) THEN RAISE EXCEPTION 'Expected empty test database'; END IF;
INSERT INTO public.app_users(id,cognito_sub,display_name) VALUES
('10000000-0000-0000-0000-000000000001','synthetic-a','Synthetic A'),
('10000000-0000-0000-0000-000000000002','synthetic-b','Synthetic B'),
('10000000-0000-0000-0000-000000000003','synthetic-director','Synthetic Director'),
('10000000-0000-0000-0000-000000000004','synthetic-manager','Synthetic Manager');
INSERT INTO public.member_roles(user_id,role) VALUES
('10000000-0000-0000-0000-000000000001','member'),
('10000000-0000-0000-0000-000000000002','member'),
('10000000-0000-0000-0000-000000000003','director'),
('10000000-0000-0000-0000-000000000004','manager');
INSERT INTO public.volunteer_profiles(user_id,biography,profile_visibility)
VALUES ('10000000-0000-0000-0000-000000000001','Synthetic A','private'),('10000000-0000-0000-0000-000000000002','Synthetic B','private');
INSERT INTO public.volunteer_contact_private(user_id,contact_email) VALUES
('10000000-0000-0000-0000-000000000001','synthetic-a@example.invalid'),('10000000-0000-0000-0000-000000000002','synthetic-b@example.invalid');
INSERT INTO public.activities(id,participant_id,category,title,description,started_at,ended_at,record_status,participant_attested_at,participant_legal_attestation)
VALUES ('20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000002','collective_building','Synthetic activity','Synthetic test only',now()-interval '2 hours',now()-interval '1 hour','submitted',now(),'Synthetic participant declaration used exclusively to test database constraints.');
INSERT INTO public.identity_verifications(user_id,provider_case_id,status)
VALUES ('10000000-0000-0000-0000-000000000002','synthetic-verification','pending');
END $cw_seed$;

SET LOCAL ROLE cw_api;

DO $cw_member$ BEGIN
PERFORM set_config('app.cognito_sub','synthetic-a',true);
PERFORM set_config('app.user_id','10000000-0000-0000-0000-000000000001',true);
ASSERT app.has_role('member') AND NOT app.has_role('manager');
ASSERT (SELECT count(*)=1 FROM public.volunteer_profiles), 'private profile isolation';
ASSERT (SELECT count(*)=1 FROM public.volunteer_contact_private), 'private contact isolation';
BEGIN
 PERFORM 1 FROM public.identity_verifications;
 RAISE EXCEPTION 'legacy proofing records readable';
EXCEPTION WHEN insufficient_privilege THEN NULL; END;
ASSERT NOT EXISTS(SELECT FROM public.activities), 'other volunteer activity isolation';
UPDATE public.volunteer_contact_private SET contact_email='forbidden@example.invalid' WHERE user_id='10000000-0000-0000-0000-000000000002';
ASSERT NOT FOUND, 'member changed another contact';
BEGIN
 INSERT INTO public.membership_qualifying_ledger(user_id,minutes,reason,entered_by) VALUES ('10000000-0000-0000-0000-000000000001',60,'Unauthorized test','10000000-0000-0000-0000-000000000001');
 RAISE EXCEPTION 'member inserted qualifying hours';
EXCEPTION WHEN insufficient_privilege THEN NULL; END;
BEGIN
 INSERT INTO public.activity_verifications(activity_id,verifier_id,outcome,verified_minutes) VALUES ('20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','confirmed',60);
 RAISE EXCEPTION 'member performed unauthorized verification';
EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $cw_member$;

DO $cw_director$ BEGIN
PERFORM set_config('app.cognito_sub','synthetic-director',true);
PERFORM set_config('app.user_id','10000000-0000-0000-0000-000000000003',true);
ASSERT app.has_role('director') AND NOT app.has_role('manager');
ASSERT (SELECT count(*)=2 FROM public.volunteer_contact_private), 'director cannot inspect contacts';
ASSERT (SELECT count(*)=1 FROM public.activities), 'director cannot inspect activity';
UPDATE public.volunteer_contact_private SET contact_email='forbidden@example.invalid' WHERE user_id='10000000-0000-0000-0000-000000000002';
ASSERT NOT FOUND, 'director modified contact';
UPDATE public.volunteer_profiles SET biography='forbidden' WHERE user_id='10000000-0000-0000-0000-000000000002';
ASSERT NOT FOUND, 'director modified profile';
BEGIN
 INSERT INTO public.membership_qualifying_ledger(user_id,minutes,reason,entered_by) VALUES ('10000000-0000-0000-0000-000000000002',60,'Unauthorized test','10000000-0000-0000-0000-000000000003');
 RAISE EXCEPTION 'director inserted qualifying hours';
EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $cw_director$;

DO $cw_manager$ BEGIN
PERFORM set_config('app.cognito_sub','synthetic-manager',true);
PERFORM set_config('app.user_id','10000000-0000-0000-0000-000000000004',true);
ASSERT app.has_role('manager');
UPDATE public.volunteer_contact_private SET contact_email='synthetic-updated@example.invalid' WHERE user_id='10000000-0000-0000-0000-000000000002';
ASSERT FOUND, 'manager cannot update contacts';
UPDATE public.volunteer_profiles SET biography='Synthetic updated' WHERE user_id='10000000-0000-0000-0000-000000000002';
ASSERT FOUND, 'manager cannot update profiles';
INSERT INTO public.activity_verifications(activity_id,verifier_id,outcome,verified_minutes) VALUES ('20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000004','partially_confirmed',30);
INSERT INTO public.membership_qualifying_ledger(user_id,minutes,reason,source_activity_id,entered_by) VALUES ('10000000-0000-0000-0000-000000000002',30,'Synthetic verified test','20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000004');
ASSERT (SELECT count(*)=1 AND sum(minutes)=30 FROM public.membership_qualifying_ledger);
ASSERT (SELECT count(*)=1 AND sum(total_minutes)=30 FROM public.admin_volunteer_monthly_stats);
ASSERT (SELECT count(*)>=4 FROM public.admin_audit_log WHERE actor_id='10000000-0000-0000-0000-000000000004'), 'privileged actions were not audited';
END $cw_manager$;

ROLLBACK;
