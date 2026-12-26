# Private monthly certification

Only a manager or administrator on the private surface may issue or administratively retrieve a certificate. A director cannot download another volunteer’s signature-bearing document. Both administrative actions require production mode and issuance enabled. Volunteers can download their own existing, non-revoked issued document from their profile in production. Preview never issues official records.

Mount the exact approved PNG read-only outside the web root and release tree on the private host. The service account must have read access. Use a root-owned directory and restrict the file to root and the service group. Supply CERTIFICATION_SIGNATURE_FILE as an absolute local path. Never commit the image or include it in a build context, environment variable, log, or public bucket.

The approved first-page PDF crop was rendered with Poppler at 300 dpi. The approved PNG has SHA-256
`686fd2e20d752a7d0a16b18e9de10133763d689b323d04321262b48e15917382`.
Verify the protected copy independently with sha256sum. Pin this digest in CERTIFICATION_APPROVED_SIGNATURE_SHA256. The monthly_certification_signer setting must carry the same signature_sha256, the protected signature_object_key, signature_asset_status verified, name CK Cameron, and title Founder and Executive Director. Enable CERTIFICATION_ISSUANCE_ENABLED only after private installation, production identity checks and authorization review. No image is fetched from a database-supplied location.

Before issuance, confirm the participant’s self-reported non-placeholder name, reporting month and latest reviewed durations. A manager must match the supplied name to the volunteer’s profile; no independently verified legal identity is claimed. The reported month uses database time. Review the immutable record. The authenticated owner may download the same HTML from their volunteer profile in production. Open the downloaded document locally and print to PDF if required. It contains personal information and a reusable signature image. The image does not provide a cryptographic document signature. Verify disputed copies against the stored record ID. Revoked records cannot be downloaded again. Existing downloaded copies must be checked against the status endpoint.

Reprints use the stored statement and original issue date. They fail closed if the current signer or digest differs from the original. Preserve old assets securely for a future key rotation procedure. No signed documents or signer PNGs are used by CI.

## Volunteer test letters and sample

The profile offers a fixed fictitious unsigned sample without prerequisites. In test deployment only, choose a month to generate an unsigned preview from your own latest confirmed or partially confirmed participant-attested minutes. Both demonstration files display prominent NOT VALID markings, omit the real signature, certificate number, QR and cryptographic proof, and never create an issued record. The HTML downloads can be opened locally and printed or saved as PDF.

The sample and new signed/unsigned monthly letters include event-by-event reported and reviewed minutes, descriptions and beneficiary labels. Only positive independently reviewed and participant-attested minutes are certified. Other entries are listed separately and clearly excluded. The full itemized document is signed for official issuance; downloads of historical signed certificates are unchanged.
