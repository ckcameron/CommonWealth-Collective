# Volunteer and administration feature model

## Volunteer profile
Each authenticated volunteer owns a profile with an optional photo, biography, interests, skills offered, organizations they volunteer with, and independently controlled profile/contact visibility. Contact details default to private. Profile photo and activity media are stored in private object storage and served through short-lived signed URLs after authorization.

## Scheduling and contribution log
Volunteers can schedule availability and record activities with start/end timestamps, organization, category, description, location, and media consent. The activity record is the participant's report; the participant attests to it. Organization verification is a separate record attributed to a reviewer. Membership-qualifying time is a separate, append-only ledger; it may be granted by authorized manager workflow, with reason, actor, and policy version. Do not infer qualifying hours from unreviewed activity or let a volunteer edit their own qualifying ledger.

## Forums
Member forums include event discussion, collective structure/bylaws, organizational development, help-needed requests, and skills-offered posts. Posts and replies are moderated by manager/admin roles. Moderation is auditable and must preserve the original content in audit history rather than silently rewriting it. Directors may read but do not moderate by virtue of director status alone.

## Events and announcements
Public homepage announcements are explicitly published and may have scheduled start/expiry. The events page separates upcoming events from completed events. Completed public events can include consent-cleared media and summaries. Meeting notes and conference links use audience-specific access policies.

## Private administration
The admin interface is a separate application/deployment reachable only over VPN/private network. It is not a public route and must not be included in the public frontend bundle. Manager/admin may edit profiles, review contacts, verify reported time, adjust qualifying-time ledger with reasons, moderate forums, manage announcements/events/meeting notes/conference scheduling, and edit public site content. Directors receive read-only access. All privileged actions require MFA assurance, role checks, audit records, and private-network origin controls.

## Current implementation status
The branch contains the volunteer profile/activity and member-forum UI, public announcements and event feeds, an Aurora-native schema/RLS baseline, and Terraform for Aurora Global Database plus Cognito TOTP MFA. The frontend still uses Supabase Auth/data access and must be migrated to Cognito plus a server-side API before the Aurora backend can serve it. The private admin application, media pipeline, volunteer availability scheduler, full forum replies, web-conference provider integration, and production AWS application/network/backup infrastructure remain unimplemented.
