-- Explicit acceptance of the current legal text, independently of Cognito auth.
BEGIN;
CREATE TABLE public.user_agreements (
 user_id uuid NOT NULL REFERENCES public.app_users(id) ON DELETE CASCADE,
 agreement_version text NOT NULL CHECK(length(agreement_version) BETWEEN 1 AND 80),
 accepted_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(user_id,agreement_version)
);
ALTER TABLE public.user_agreements ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.user_agreements FROM cw_api;
GRANT SELECT ON public.user_agreements TO cw_api;
GRANT INSERT(user_id,agreement_version) ON public.user_agreements TO cw_api;
CREATE POLICY agreement_owner_read ON public.user_agreements FOR SELECT USING(user_id=app.current_user_id());
CREATE POLICY agreement_owner_accept ON public.user_agreements FOR INSERT WITH CHECK(user_id=app.current_user_id());
COMMIT;
