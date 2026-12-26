-- Permit only the owner to retrieve their existing proof while preserving
-- manager/admin issuance and the existing immutable records.
BEGIN;
CREATE POLICY proof_owner_read ON public.certificate_proofs FOR SELECT
 USING (EXISTS (
   SELECT 1 FROM public.monthly_volunteer_certifications c
   WHERE c.id=certificate_id AND c.participant_id=app.current_user_id()
     AND c.status='issued'
 ) AND EXISTS (
   SELECT 1 FROM app.certificate_status(certificate_id) s WHERE s.state='issued'
 ));
COMMIT;
