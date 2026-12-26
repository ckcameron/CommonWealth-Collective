-- Optional, non-sensitive publication labels. Existing activity records and
-- issued proofs remain intact; no location/contact information is copied.
BEGIN;
ALTER TABLE public.activities
 ADD COLUMN certificate_beneficiary text CHECK(certificate_beneficiary IS NULL OR length(trim(certificate_beneficiary)) BETWEEN 1 AND 160),
 ADD COLUMN certificate_description text CHECK(certificate_description IS NULL OR length(trim(certificate_description)) BETWEEN 1 AND 280);
COMMIT;
