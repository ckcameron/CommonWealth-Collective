-- Remove external identity proofing from application access, retaining any
-- historical records for authorized retention/privacy review by the schema owner.
BEGIN;
REVOKE ALL ON public.identity_verifications FROM cw_api;
DROP POLICY identity_verifications_read ON public.identity_verifications;
CREATE POLICY app_users_self_reported_name ON public.app_users FOR UPDATE
 USING(id=app.current_user_id() AND cognito_sub=app.current_cognito_sub())
 WITH CHECK(id=app.current_user_id() AND cognito_sub=app.current_cognito_sub());
COMMIT;
