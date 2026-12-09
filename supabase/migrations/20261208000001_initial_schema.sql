-- CommonWealth Collective: initial relational model
-- PostgreSQL 15+. This migration defines storage only; authentication, object
-- storage, authorization policies, and operational retention remain separate.
BEGIN;

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE app_users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_subject text NOT NULL UNIQUE,
  display_name text NOT NULL CHECK (length(trim(display_name)) BETWEEN 1 AND 120),
  email text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE organizations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 200),
  description text,
  website_url text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE activities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  participant_id uuid NOT NULL REFERENCES app_users(id) ON DELETE RESTRICT,
  organization_id uuid REFERENCES organizations(id) ON DELETE SET NULL,
  category text NOT NULL CHECK (category IN (
    'mutual_aid', 'education', 'storytelling_culture',
    'external_volunteering', 'community_action', 'collective_building', 'other'
  )),
  title text NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 160),
  description text NOT NULL CHECK (length(trim(description)) BETWEEN 1 AND 5000),
  location_label text,
  started_at timestamptz NOT NULL,
  ended_at timestamptz NOT NULL,
  duration_minutes integer GENERATED ALWAYS AS (
    (extract(epoch FROM (ended_at - started_at)) / 60)::integer
  ) STORED,
  visibility text NOT NULL DEFAULT 'private'
    CHECK (visibility IN ('private', 'members', 'public')),
  participant_attested_at timestamptz,
  record_status text NOT NULL DEFAULT 'draft'
    CHECK (record_status IN ('draft', 'submitted', 'withdrawn')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (ended_at > started_at),
  CHECK (ended_at - started_at <= interval '24 hours'),
  CHECK (duration_minutes BETWEEN 1 AND 1440)
);

CREATE INDEX activities_participant_started_idx
  ON activities (participant_id, started_at DESC);
CREATE INDEX activities_category_started_idx
  ON activities (category, started_at DESC);
CREATE INDEX activities_organization_idx
  ON activities (organization_id) WHERE organization_id IS NOT NULL;

CREATE TABLE activity_media (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  activity_id uuid NOT NULL REFERENCES activities(id) ON DELETE CASCADE,
  uploaded_by uuid NOT NULL REFERENCES app_users(id) ON DELETE RESTRICT,
  storage_key text NOT NULL UNIQUE,
  media_type text NOT NULL CHECK (media_type IN ('image', 'video', 'document')),
  original_filename text NOT NULL,
  byte_size bigint NOT NULL CHECK (byte_size BETWEEN 1 AND 25000000),
  visibility text NOT NULL DEFAULT 'private'
    CHECK (visibility IN ('private', 'members', 'public')),
  consent_confirmed boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE activity_verifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  activity_id uuid NOT NULL REFERENCES activities(id) ON DELETE RESTRICT,
  verifier_id uuid NOT NULL REFERENCES app_users(id) ON DELETE RESTRICT,
  outcome text NOT NULL CHECK (outcome IN ('confirmed', 'partially_confirmed', 'unable_to_verify', 'disputed')),
  verified_minutes integer CHECK (verified_minutes IS NULL OR verified_minutes BETWEEN 0 AND 1440),
  note text CHECK (note IS NULL OR length(note) <= 2000),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX activity_verifications_activity_idx
  ON activity_verifications (activity_id, created_at DESC);

CREATE TABLE monthly_attestations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  participant_id uuid NOT NULL REFERENCES app_users(id) ON DELETE RESTRICT,
  reporting_month date NOT NULL CHECK (extract(day FROM reporting_month) = 1),
  submitted_at timestamptz NOT NULL DEFAULT now(),
  participant_statement text NOT NULL
    CHECK (length(trim(participant_statement)) BETWEEN 10 AND 2000),
  activity_count integer NOT NULL CHECK (activity_count >= 0),
  total_minutes integer NOT NULL CHECK (total_minutes >= 0),
  collective_building_minutes integer NOT NULL
    CHECK (collective_building_minutes BETWEEN 0 AND total_minutes),
  snapshot jsonb NOT NULL,
  UNIQUE (participant_id, reporting_month)
);

CREATE TABLE membership_policy_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  version integer NOT NULL UNIQUE CHECK (version > 0),
  minimum_collective_minutes integer CHECK (minimum_collective_minutes IS NULL OR minimum_collective_minutes >= 0),
  effective_from date NOT NULL,
  approved_at timestamptz,
  approved_by uuid REFERENCES app_users(id) ON DELETE RESTRICT,
  policy_text text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((approved_at IS NULL) = (approved_by IS NULL))
);

CREATE TABLE membership_applications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  applicant_id uuid NOT NULL REFERENCES app_users(id) ON DELETE RESTRICT,
  policy_version_id uuid REFERENCES membership_policy_versions(id) ON DELETE RESTRICT,
  statement text NOT NULL CHECK (length(trim(statement)) BETWEEN 10 AND 5000),
  status text NOT NULL DEFAULT 'submitted'
    CHECK (status IN ('draft', 'submitted', 'under_review', 'accepted', 'declined', 'withdrawn')),
  submitted_at timestamptz,
  decided_at timestamptz,
  decision_record text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((status IN ('accepted', 'declined')) = (decided_at IS NOT NULL))
);

CREATE TABLE events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 180),
  description text NOT NULL CHECK (length(trim(description)) BETWEEN 1 AND 5000),
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  timezone_name text NOT NULL DEFAULT 'America/Los_Angeles',
  location_label text,
  visibility text NOT NULL DEFAULT 'public'
    CHECK (visibility IN ('members', 'public')),
  status text NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'published', 'cancelled', 'completed')),
  created_by uuid REFERENCES app_users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_at > starts_at)
);
CREATE INDEX events_public_schedule_idx
  ON events (starts_at) WHERE status = 'published' AND visibility = 'public';

-- Append-only record of consequential edits. Application code must write a
-- corresponding audit row in the same transaction as each activity change.
CREATE TABLE activity_audit_log (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  activity_id uuid NOT NULL REFERENCES activities(id) ON DELETE RESTRICT,
  actor_id uuid REFERENCES app_users(id) ON DELETE SET NULL,
  action text NOT NULL CHECK (action IN ('created', 'updated', 'submitted', 'withdrawn')),
  before_state jsonb,
  after_state jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX activity_audit_activity_idx
  ON activity_audit_log (activity_id, created_at);

COMMIT;
