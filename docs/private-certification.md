# Private monthly certification

Only a manager or administrator on the private surface can issue or retrieve a certificate. A director cannot download a signature-bearing document. Both actions require production mode and issuance enabled. The preview stays disabled.

Mount the exact approved PNG read-only outside the web root and release tree on the private host. The service account must have read access. Use a root-owned directory and restrict the file to root and the service group. Supply CERTIFICATION_SIGNATURE_FILE as an absolute local path. Never commit the image or include it in a build context, environment variable, log, or public bucket.

The approved first-page PDF crop was rendered with Poppler at 300 dpi. The approved PNG has SHA-256
`686fd2e20d752a7d0a16b18e9de10133763d689b323d04321262b48e15917382`.
Verify the protected copy independently with sha256sum. Pin this digest in CERTIFICATION_APPROVED_SIGNATURE_SHA256. The monthly_certification_signer setting must carry the same signature_sha256, the protected signature_object_key, signature_asset_status verified, name CK Cameron, and title Founder and Executive Director. Enable CERTIFICATION_ISSUANCE_ENABLED only after private installation, production identity checks and authorization review. No image is fetched from a database-supplied location.

Before issuance, verify the participant name and ID, reporting month and latest reviewed durations. A manager must supply the confirmed name matching any existing non-placeholder display name. A completed identity case is mandatory. The reported month uses database time. Review the immutable record and deliver the HTML file securely to the volunteer. Open the downloaded document locally and print to PDF if required. It contains personal information and a reusable signature image. The image does not provide a cryptographic document signature. Verify disputed copies against the stored record ID.

Reprints use the stored statement and original issue date. They fail closed if the current signer or digest differs from the original. Preserve old assets securely for a future key rotation procedure. No signed documents or signer PNGs are used by CI.
