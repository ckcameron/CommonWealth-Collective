# Volunteer and administration feature model

## Volunteer profile
Each authenticated volunteer owns a profile with biography, interests, skills, organizations, a qualifying-hours summary, independently controlled contact preferences and a private image/video gallery. Contact details default to private. [Profile media](profile-media.md) uses private object storage, explicit optional per-file promotional consent and short-lived authorized access. No upload automatically becomes publicly visible, and a profile portrait selector or public directory is not implied by the visibility preference.

## Scheduling and contribution log
Volunteers can record activities with start/end timestamps, organization, category, description, location, and media consent. The activity record is the participant's report; the participant attests to it. Organization verification is a separate record attributed to a reviewer. Membership-qualifying time is a separate, append-only ledger; it may be granted by authorized manager workflow, with reason, actor, and policy version. Do not infer qualifying hours from unreviewed activity or let a volunteer edit their own qualifying ledger.

## Forums
Authenticated community discussion and membership-restricted governance categories include event discussion, collective structure/bylaws, organizational development, help-needed requests, and skills-offered posts. The [structured skill exchange](skill-exchange.md) allows role/skill listings, organizational needs, search and filters, replies and owner closing/reopening. Posts and replies are moderated by manager/admin roles. Moderation is auditable and must preserve the original content in audit history rather than silently rewriting it. Directors may read but do not moderate by virtue of director status alone.

## Events and announcements
Public homepage announcements are explicitly published and may have scheduled start/expiry. The events page separates upcoming events from completed events. Completed public events can include consent-cleared media and summaries. Meeting notes and conference links use audience-specific access policies.

## Private administration
The admin interface is a separate application/deployment reachable only over approved private networking or an authorized Systems Manager tunnel. It is not a public route and must not be included in the public frontend bundle. Manager/admin may edit profiles, review contacts, verify reported time, adjust qualifying-time ledger with reasons, moderate forums, manage announcements/events/meeting notes/conference scheduling, and edit public site content. Directors receive read-only access. All privileged actions require MFA assurance, role checks, audit records, and private-network origin controls.

## Current implementation status
The volunteer workspace, member forum and public feeds use the Fastify API. Cognito handles email registration and authenticator MFA. The private admin UI includes dashboard and ticket workflows, activity review, qualifying-hour operations, member and application views, event/announcement and meeting administration, financial accountability and published meeting-archive workflows, and printable draft risk documents. Meeting recording authorization and storage are implemented in source; availability scheduling and full conference-provider integration remain incomplete. Profile media and the structured exchange are implemented in source, with isolated migrations and test coverage, but live deployment requires release-specific verification of storage, database migration, IAM and UI. Production media requires a malware-screening and publication review process.


Volunteer identity is self-reported. The Collective knows volunteers by their supplied names and attests to those identities as reported, not to independently verified legal identity. No identity documents are collected; email confirmation, MFA, role authorization and review of volunteer activities remain required for their respective purposes.
