# CommonWealth Collective

Responsive public-facing community site and initial volunteer/community data foundation.

## Front end
- React 18, TypeScript, Vite, Lucide icons.
- Public Home, About, Get Involved, Membership, Calendar, and Account views.
- Punk/zine-inspired visual system.
- Local development: `npm install && npm run dev`; production build: `npm run build`.

## Backend
Supabase Auth and PostgreSQL remain the current application identity/data foundation. Ordered migrations in `supabase/migrations/` create participant activity records, attestations, membership policy versions, Credflare verification metadata, volunteer profile fields, private contact records, qualifying-hours ledger, announcements, member forums, event media metadata, meeting notes, web-conference metadata, and audit records.

Credflare is the identity-proofing provider, not the login provider. See [Supabase and identity setup](docs/supabase-and-identity.md).

## Security and architecture
- Contact details are stored separately from discoverable profile data. Profile and contact visibility are independently controlled.
- Directors are read-only for private contacts and qualifying-hours records. Manager/admin actions are privileged and must be audited.
- Qualifying membership time is a separate append-only positive/negative ledger with an actor and reason; it is not a participant-editable total and must not be inferred from unreviewed activity.
- Forum access is member-only; moderator controls are manager/admin.
- Admin must be a separately deployed private-network application behind VPN/internal ALB. It must not be a hidden public route or bundled into the public frontend.
- Target AWS topology, encryption, retention, backup, regional failover, and post-quantum crypto-agility requirements are documented in [production architecture](docs/production-architecture.md).
- Feature boundaries are documented in [volunteer and admin features](docs/volunteer-and-admin-features.md).

## Important deployment status
This repository is not deployed. No Supabase project is linked, migrations have not been applied or RLS-tested, Credflare credentials/profile are not configured, and no AWS resources have been provisioned. The volunteer workspace includes a TOTP enrollment/challenge gate and AAL2-restrictive RLS migration, but these controls become active only after the migrations and hosted Auth configuration are applied. The migration and architecture documents are implementation artifacts, not evidence of a production control.

The requested AWS multi-region database topology conflicts with the current choice of Supabase Postgres as the system of record. The architecture document describes the two viable paths; choose one before infrastructure implementation. Do not claim three-region database HA while retaining a single-region managed Supabase project.

## Launch gates
Before real member data is collected: decide Supabase versus Aurora, enable hosted TOTP, apply migrations in staging and test AAL2, test every RLS path, complete Credflare Sandbox end-to-end testing and recovery, build private media upload/delivery, deploy the isolated admin portal, implement auditable admin workflows, provision infrastructure as code, test regional failover and twice-daily backup restores, and complete privacy/security review.

## Governance decisions still required
Legal entity and filings; approved board/manager identities; membership qualifying-hour threshold and policy; dues; meeting cadence; privacy/retention/media-consent policies; public contact details and meeting links. No threshold or leadership identity is hard-coded.
