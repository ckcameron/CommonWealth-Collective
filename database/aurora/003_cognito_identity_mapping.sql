-- Cognito first-login mapping. The API sets app.cognito_sub only after
-- validating the JWT signature, issuer, app client, token_use, and expiry.
BEGIN;
CREATE FUNCTION app.current_cognito_sub() RETURNS text
LANGUAGE sql STABLE SET search_path=''
AS $$ SELECT nullif(current_setting('app.cognito_sub',true),'') $$;
REVOKE ALL ON FUNCTION app.current_cognito_sub() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.current_cognito_sub() TO cw_api;

CREATE POLICY app_users_cognito_lookup ON public.app_users FOR SELECT
USING(cognito_sub=app.current_cognito_sub());
CREATE POLICY app_users_cognito_first_login ON public.app_users FOR INSERT
WITH CHECK(cognito_sub=app.current_cognito_sub());

-- The API may update only the display name. Cognito subject and email are
-- identity claims and are not editable through profile-management endpoints.
REVOKE UPDATE ON public.app_users FROM cw_api;
GRANT UPDATE(display_name,updated_at) ON public.app_users TO cw_api;
COMMIT;
