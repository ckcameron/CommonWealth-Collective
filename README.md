# CommonWealth Collective

Responsive public-facing website and the initial data foundation for CommonWealth Collective.

## Front end

- React 18, TypeScript, Vite, and Lucide icons
- Responsive Home, About, Get Involved, Membership, Calendar, and Account views
- Punk/zine-inspired visual system
- Local development: `npm install && npm run dev`
- Production build: `npm run build`

## Database foundation

Supabase CLI migrations are in `supabase/migrations/`:

1. Initial application schema for profiles, organizations, participant activity, media metadata, attestations, membership policy, applications, events, and audit records.
2. Timestamp maintenance and append-only protections.
3. Supabase Auth UUID integration, profile-on-signup trigger, Row Level Security policies, role assignments, and Credflare case metadata.

The browser client is in `src/lib/supabase.ts`. Account registration, sign-in, and the initial Credflare verification UI are in the Account page. The authenticated Edge Function is `supabase/functions/credflare-verification/`.

See [docs/data-model.md](docs/data-model.md) and [docs/supabase-and-identity.md](docs/supabase-and-identity.md) for architecture, setup, security boundaries, and deployment instructions.

The code is committed but has **not** been deployed: no Supabase project has been linked, migrations have not been applied, and Credflare Sandbox credentials/profile have not been configured. The function and browser integration have not yet been exercised end-to-end.

## Contribution-record semantics

- Participants report and attest to their own activities.
- Organizational verification is a separate, attributable record.
- `collective_building` is a subset of overall contribution time and must not be double-counted.
- Membership thresholds are not hard-coded; they must come from a formally adopted, versioned policy.
- A contribution summary is not a promise that DPSS, DHCS, or any other third party will accept an activity or hour.

## Security and launch gates

Before collecting real member data, configure the Supabase project, apply and test migrations/RLS, deploy and test the Edge Function against Credflare Sandbox, and complete private media delivery, upload validation, audit transactions, retention/deletion, consent, incident response, password recovery, MFA policy, and accessible data-export workflows. The current code is an integration foundation, not a production security certification.

## Decisions still required

- Confirm legal entity name and jurisdictional filings.
- Confirm board and manager names/bios and approved governance documents.
- Adopt membership eligibility, contribution thresholds, dues policy, and meeting cadence.
- Confirm public contact details, domain, and virtual meeting URL.
- Approve privacy, retention, media release, safeguarding, and record-correction policies.

## Brand and affiliation

CommonWealth Collective is independently organized. The About page credits the founder's time at Noisebridge as an inspiration and expressly states that the organizations are not affiliated.
