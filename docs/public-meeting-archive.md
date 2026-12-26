# Public meeting archive

The public `/meeting-archive` route and anonymous read-only API list published, reviewed records. People do not need an account. A record contains a meeting date, title, public agenda, reviewed minutes, reviewed transcript and optional recording link. Text is displayed literally, not interpreted as HTML/Markdown. The archive is separate from member-only joining URLs, private notes and the board/manager record tables. No existing data is copied or automatically published.

## Local meeting and recording workflow

1. Arrange a virtual meeting using the approved conference provider; keep attendee/joining URLs private. Explain recording and intended public release in advance and obtain any required consent/permission.
2. Record locally, transcribe locally or via an appropriately approved service, and prepare minutes. Review and redact the recording, transcript and minutes; remove personal or sensitive details and private joining links. Never enter real participant information into the test environment.
3. After saving a private draft, a manager can upload the consent-cleared local recording through the administration portal. Choose an allowed audio/video file no larger than 500 MiB. The browser receives a short-lived signed form for a dedicated private KMS-encrypted S3 bucket, uploads directly, then verifies the uploaded object. Its immutable S3 version is pinned. Download the verified version from the private console and review it before publication. If native upload is not configured, an authorized administrator may instead manually upload a reviewed recording to an approved external media host, with no private drafts or attendee information in its public-release prefix.
4. In the isolated administration portal, open **Public meeting archive**, load records, and create a private draft (or edit a draft/retracted entry). Select the date and enter the public title, agenda, minutes and transcript. Attach a managed upload after saving the draft, or optionally enter a checked recording URL if an approved external directory is configured; the options are mutually exclusive. In preview, explicitly mark all content fictional.
5. Save, examine the saved text and linked recording, and confirm both review and consent clearance before publishing. Publication is a separate manager/admin-only operation. Text-only records are allowed when a recording is unavailable. Directors may inspect archive drafts but cannot edit, publish or retract.
6. The new entry is public only after publication succeeds. To correct a record, retract, edit the now-private draft, review, and publish again. Retraction removes both the public list entry and detail endpoint immediately (no-store responses), and blocks new managed download links. Existing signed links expire within 60 seconds, but in-flight or downloaded copies cannot be recalled. An external media host must independently revoke access/remove its published object if necessary; the application does not delete remote objects. Discarding a draft association also does not delete the object.

## Deployment and recording storage requirements

- Apply `database/aurora/012_public_meeting_archive.sql` and `014_meeting_recording_uploads.sql` to the database before releasing web, public API and private admin API/bundle. It creates a separate RLS-protected table without moving any historic notes. Admin publication/edit/retraction is audited by actor and state, without duplicating transcript or minutes into the audit log.
- Set the public and private API processes' `DEPLOYMENT_ENVIRONMENT` to `test` or `production`. Unknown modes fail closed. Test archives are stored as fictional test records and cannot appear in production responses; production records cannot appear in test responses. The UI discloses test status.
- Optional `MEETING_ARCHIVE_RECORDING_BASE_URL`: a dedicated HTTPS directory (e.g. `https://recordings.example.org/public-meetings/`, illustrative only) controlled by the organization and approved for public releases. Set exactly the same value on both API surfaces **only after** provisioning and verifying the managed media serving layer for that environment. Separate test and production directories/accounts. Without configuration, recording links are rejected and text-only archive entries continue to work.
- Only canonical, direct, query-free, credential-free media URLs with `.mp4`, `.webm`, `.m4a`, `.mp3`, `.ogg`, or `.wav` extensions and safe path segments beneath the approved base are accepted. The API does not fetch user URLs, issue redirects, or use an arbitrary storage URL. The manager must check object identity, accessibility and publication rights before release. Browser links are opened with no referrer; the media host receives the usual viewer network information.
- Native browser upload/download is implemented in source and enabled only after the separate recording bucket, versioning, scoped IAM and configuration are deployed. Never reuse code-release buckets. Configure both API surfaces with `MEETING_ARCHIVE_BUCKET` (DNS-compatible bucket name, no dots), `MEETING_ARCHIVE_REGION` and `MEETING_ARCHIVE_KMS_KEY_ARN` (exact key ARN in that region). The public task role requires `s3:GetObjectVersion` and `kms:Decrypt`; the private admin role requires `s3:PutObject`, `s3:GetObject`, `s3:GetObjectVersion`, `kms:GenerateDataKey` and `kms:Decrypt`. Scope all object grants to the matching `meeting-archive/test/*` or `meeting-archive/production/*` prefix and separate environments. Scope KMS to encryption context and S3 service; enforce TLS, block all public ACL/policy grants and require the pinned SSE-KMS key on uploads. Select a secure lifecycle/retention policy for abandoned uploads and superseded versions, preserving any pinned published versions. Versioning is mandatory; verification rejects absent/null version IDs.
- Configure S3 CORS to allow POST only from the private admin origin (test: `https://localhost:8443`) with Content-Type, and add the exact bucket's standard regional S3 HTTPS host to the admin CSP connect-src. No broad S3 origins. Browser uploads and downloads use signed role credentials over the public S3 endpoint, so do not block them via an unconditional VPC-endpoint-only policy; restrict private API gateway endpoint access to required object operations and prefix. Never open bucket public access.
- An upload grant is valid 600 seconds and permits only one random generated storage key, exact file size, allowed MIME type and required SSE-KMS fields. Size and MIME/encryption/version metadata are verified via HeadObject before marking upload complete, and the same version is rechecked at publication. This is not malware scanning or content sniffing; the manager must check the local recording and verified copy for consent, media validity, and unwanted private data. Automated malware scanning is a separate production release gate. No signed URL is persisted. Public and private download grants bind the verified version, use attachment response disposition, and last 60 seconds. Public grants are limited to currently published matching-environment records. Pending uploads and unpublished/retracted entries are not downloadable publicly.

## Validation

Disposable PGlite test covers anonymous visibility, director read-only, ordinary volunteer denial, manager draft/publish/retract, no private-note leakage, cross-environment isolation, mandatory review and consent, safe media link validation, and retraction. A new public browser scenario verifies navigation and accessible transcript/minutes view with fictional mock data. The S3 signing test decodes a locally generated POST policy and tests version-bound GET signatures without AWS network calls. A disposable DB test uses an injected fake media service for upload verification and public retrieval/retraction. No live media upload or real recording is used; live hosting, permissions, CORS and transfers require the reviewed deployment and acceptance test.

### Preview infrastructure rollout (source only; no live deployment implied)

`infra/aws/application-test/meeting-archive.json` is a separate, preview-only
CloudFormation stack. Supply the actual existing **role names** (not ARNs):
`PublicTaskRoleName` (ECS application TaskRole) and `PrivateAdminRoleName`
(isolated admin EC2 AdminRole). Region is us-west-2. Validate and review a
change set with IAM capability before adoption. It creates a private S3 bucket,
a rotating KMS key, enforced TLS and explicit exact KMS upload fields, versioning,
and tightly scoped inline IAM policies. It does not replace the existing Aurora,
runtime, or admin stacks. Bucket, bucket policy and key are retained on deletion
or replacement; detach access policies before decommissioning and separately
plan retained resource ownership. Any storage, requests and KMS costs are
incremental. No object expiration is configured because immutable pinned
versions must not disappear accidentally.

1. Capture and preserve current stack parameters, template versions, database
   backup/recovery plan and running release digests. Provision the separate
   archive stack only after reviewing role names, region, account and change set.
   Read its output values `MeetingArchiveBucket`, `MeetingArchiveKmsKeyArn`,
   and `MeetingArchiveRegion`.
2. Review and update `infra/aws/admin-test/host.json` (generated by
   `render.py`) with `MeetingArchiveBucket` to permit the isolated AdminRole
   S3 gateway endpoint to perform HEAD/GetObject/GetObjectVersion only on
   `meeting-archive/test/*`. If an existing separately versioned release is
   staged in the existing source bucket, specify its exact `StagedBundleKey`
   and `StagedBundleVersion` together. This adds narrowly scoped role and
   gateway grants without changing the original boot bundle variables or
   LaunchTemplate. The staged artifact decrypt grant uses the current
   `ArtifactKmsKeyArn` via regional S3 and exact object encryption context;
   it requires the existing artifact bucket to use that key and object-level
   context (not S3 Bucket Keys). Keep the old boot bundle and CA grants.
   Verify the admin stack's change set contains no Host/LaunchTemplate
   replacement, no public ingress and no unrelated modified resources.
3. Apply migrations 012 and 014 to the test database using the existing
   migration role and mechanism, including any intervening migration(s) from
   other features. Never run production data through the preview.
4. For the public API, `infra/aws/application-test/runtime.json` adds optional
   `MeetingArchiveBucket` and `MeetingArchiveKmsKeyArn` parameters (both or
   neither); `MEETING_ARCHIVE_REGION` is set to the stack region. Use the
   approved immutable API and web images. The public ECS role can sign
   version-specific downloads only, not upload, list, or delete.
5. In the isolated admin instance, use the existing approved SSM release
   management mechanism to stage the new bundle by version and verify its
   SHA-256 before activation. Keep the rollback bundle. Do **not** change the
   original bootstrap `BundleKey`, `BundleVersion` or `BundleSha256` stack
   parameters for an in-place release. Update the existing root-owned
   `/etc/commonwealth/api.env` (mode 0640, group commonwealth) to include the
   three environment values:
   `MEETING_ARCHIVE_BUCKET=<output>`,
   `MEETING_ARCHIVE_KMS_KEY_ARN=<output>`,
   `MEETING_ARCHIVE_REGION=us-west-2`.
   Preserve all other settings, particularly
   `API_SURFACE=private`, `DEPLOYMENT_ENVIRONMENT=test` and
   `CERTIFICATION_ISSUANCE_ENABLED=false`. In the active admin HTTPS server
   configuration, append exactly
   `https://<output bucket>.s3.us-west-2.amazonaws.com` to the existing
   **connect-src** directive of Content-Security-Policy. Keep every other
   directive intact, check `nginx -t`, reload Nginx, and restart
   `commonwealth-api` using the existing service. These are deliberate
   in-place actions, not baked into the old instance UserData.
6. Verify public list/draft privacy, manager-only upload consent and test-only
   fixture controls, director read-only access, actual S3 POST from
   `https://localhost:8443` (NOT an arbitrary origin), encrypted exact object
   metadata and pinned version, reviewed publication, download expiry and
   retraction. Use **only** synthetic disposable recordings with no actual
   volunteer information. Do not publish real meetings in test. Confirm
   independent S3 public access denial and absence of direct write/list/delete
   privileges for the public runtime. On rollback, disable the feature with
   the paired empty public parameters and remove the three private environment
   values, while retaining versioned objects and the KMS key.

The direct browser POST and download use S3's regional HTTPS endpoint, so
restricting the bucket policy to the VPC endpoint would break these
short-lived signed operations. No wildcard CORS origin or browser AWS
credentials are necessary. S3 Bucket Keys remain disabled so KMS
`aws:s3:arn` encryption context matches exact object keys; SSE-KMS request
fields must match the signed POST and bucket policy. The application still
requires manager review and version pinning, so these infrastructure grants
do not make a draft public. Preview is not a production design or authorization.
