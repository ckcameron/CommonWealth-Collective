-- Preserve issued documents exactly, even when the HTML template or signer rotates.
BEGIN;
CREATE TABLE public.certificate_proofs (
  certificate_id uuid PRIMARY KEY REFERENCES public.monthly_volunteer_certifications(id),
  document text NOT NULL,
  digest text NOT NULL UNIQUE CHECK (digest ~ '^[0-9a-f]{96}$'),
  signing_key text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.certificate_revocations (
  certificate_id uuid PRIMARY KEY REFERENCES public.certificate_proofs(certificate_id),
  revoked_by uuid NOT NULL DEFAULT app.current_user_id() REFERENCES public.app_users(id),
  revoked_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.certificate_proofs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.certificate_revocations ENABLE ROW LEVEL SECURITY;
CREATE POLICY proof_access ON public.certificate_proofs FOR ALL
 USING (app.has_role('manager') OR app.has_role('admin'));
CREATE POLICY revoke_access ON public.certificate_revocations FOR ALL
 USING (app.has_role('manager') OR app.has_role('admin'))
 WITH CHECK ((app.has_role('manager') OR app.has_role('admin')) AND revoked_by=app.current_user_id());
GRANT SELECT, INSERT ON public.certificate_proofs,public.certificate_revocations TO cw_api;
CREATE TRIGGER proof_immutable BEFORE UPDATE OR DELETE ON public.certificate_proofs
 FOR EACH ROW EXECUTE FUNCTION app.prevent_certification_mutation();
CREATE TRIGGER revocation_immutable BEFORE UPDATE OR DELETE ON public.certificate_revocations
 FOR EACH ROW EXECUTE FUNCTION app.prevent_certification_mutation();
-- UUID capability lookup returns no names, hours or document contents.
CREATE FUNCTION app.certificate_status(target uuid) RETURNS TABLE(state text, digest text, signing_key text)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog
 AS $$ SELECT CASE WHEN r.certificate_id IS NOT NULL OR c.status <> 'issued' THEN 'revoked' ELSE 'issued' END,
 p.digest,p.signing_key FROM public.certificate_proofs p
 JOIN public.monthly_volunteer_certifications c ON c.id=p.certificate_id
 LEFT JOIN public.certificate_revocations r ON r.certificate_id=p.certificate_id
 WHERE p.certificate_id=target $$;
REVOKE ALL ON FUNCTION app.certificate_status(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.certificate_status(uuid) TO cw_api;
COMMIT;
