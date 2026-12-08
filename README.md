# CommonWealth Collective

Responsive public-facing website and the initial data foundation for CommonWealth Collective.

## Front end

- React 18, TypeScript, Vite, and Lucide icons
- Responsive Home, About, Get Involved, Membership, and Calendar views
- Punk/zine-inspired visual system
- Local development: `npm install && npm run dev`
- Production build: `npm run build`

## Database foundation

PostgreSQL migrations are in `database/migrations/`:

1. `001_initial_schema.sql` — profiles, organizations, participant activity, media metadata, independent verification records, monthly attestations, versioned membership policies, membership applications, events, and activity audit records.
2. `002_append_only_integrity.sql` — timestamp maintenance and append-only protections for attestations, verification history, and audit records.

See [docs/data-model.md](docs/data-model.md) for record semantics, reporting rules, authorization requirements, and deployment boundaries.

These migrations have been committed but have **not** been applied to a database. There is no deployed API, authentication integration, object-storage integration, or production data service yet.

## Contribution-record semantics

- Participants report and attest to their own activities.
- Organizational verification is a separate, attributable record.
- `collective_building` is a subset of overall contribution time and must not be double-counted.
- Membership thresholds are not hard-coded; they must come from a formally adopted, versioned policy.
- A contribution summary is not a promise that DPSS, DHCS, or any other third party will accept an activity or hour.

## Security and launch gates

Before collecting member data, implement and review authentication, server-side authorization, row-level security or equivalent controls, private media delivery, upload validation, audit transactions, retention and deletion policies, consent, incident response, and accessible account/data-export workflows. The schema is a starting point, not a production security claim.

## Decisions still required

- Confirm legal entity name and jurisdictional filings.
- Confirm board and manager names/bios and approved governance documents.
- Adopt membership eligibility, contribution thresholds, dues policy, and meeting cadence.
- Confirm public contact details, domain, and virtual meeting URL.
- Approve privacy, retention, media release, safeguarding, and record-correction policies.

## Brand and affiliation

CommonWealth Collective is independently organized. The About page credits the founder's time at Noisebridge as an inspiration and expressly states that the organizations are not affiliated.
