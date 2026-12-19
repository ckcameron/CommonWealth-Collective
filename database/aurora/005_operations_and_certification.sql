-- Operational tables required by the API and private administration surface.
-- Apply after 005_certifications_reporting_tickets.sql using the migration principal.
BEGIN;

ALTER TABLE public.activities
  ADD COLUMN IF NOT EXISTS participant_legal_attestation text;

CREATE TABLE IF NOT EXISTS public.site_tickets (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  ticket_key text GENERATED ALWAYS AS ('CW-' || lpad(id::text,7,'0')) STORED UNIQUE,
  reporter_id uuid NOT NULL REFERENCES public.app_users(id) ON DELETE RESTRICT,
  category text NOT NULL CHECK(category IN ('bug','task','content','security','accessibility')),
  title text NOT NULL CHECK(length(trim(title)) BETWEEN 5 AND 160),
  description text NOT NULL CHECK(length(trim(description)) BETWEEN 10 AND 5000),
  status text NOT NULL DEFAULT 'open' CHECK(status IN ('open','triaged','in_progress','blocked','resolved','closed')),
  priority text NOT NULL DEFAULT 'normal' CHECK(priority IN ('low','normal','high','urgent')),
  assigned_to uuid REFERENCES public.app_users(id) ON DELETE SET NULL,
  resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS site_tickets_status_priority_idx ON public.site_tickets(status,priority,created_at DESC);

CREATE TABLE IF NOT EXISTS public.organization_settings (
  setting_key text PRIMARY KEY CHECK(length(setting_key) BETWEEN 1 AND 120),
  setting_value jsonb NOT NULL,
  updated_by uuid REFERENCES public.app_users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.monthly_volunteer_certifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  participant_id uuid NOT NULL REFERENCES public.app_users(id) ON DELETE RESTRICT,
  reporting_month date NOT NULL CHECK(extract(day FROM reporting_month)=1),
  total_minutes integer NOT NULL CHECK(total_minutes>=0),
  activity_count integer NOT NULL CHECK(activity_count>=0),
  certification_statement text NOT NULL,
  participant_declaration text NOT NULL,
  activity_snapshot jsonb NOT NULL,
  participant_attested_at timestamptz NOT NULL,
  signer_name text NOT NULL,
  signer_title text NOT NULL,
  signature_object_key text NOT NULL,
  signature_sha256 text NOT NULL CHECK(signature_sha256 ~ '^[0-9a-f]{64}$'),
  issued_by uuid NOT NULL REFERENCES public.app_users(id) ON DELETE RESTRICT,
  issued_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(participant_id,reporting_month)
);

ALTER TABLE public.site_tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organization_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.monthly_volunteer_certifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS site_tickets_reporter_read ON public.site_tickets;
CREATE POLICY site_tickets_reporter_read ON public.site_tickets FOR SELECT
  USING(reporter_id=app.current_user_id() OR app.has_role('director') OR app.has_role('manager') OR app.has_role('admin'));
DROP POLICY IF EXISTS site_tickets_reporter_insert ON public.site_tickets;
CREATE POLICY site_tickets_reporter_insert ON public.site_tickets FOR INSERT
  WITH CHECK(reporter_id=app.current_user_id());
DROP POLICY IF EXISTS site_tickets_manager_update ON public.site_tickets;
CREATE POLICY site_tickets_manager_update ON public.site_tickets FOR UPDATE
  USING(app.has_role('manager') OR app.has_role('admin'))
  WITH CHECK(app.has_role('manager') OR app.has_role('admin'));

DROP POLICY IF EXISTS organization_settings_manager ON public.organization_settings;
CREATE POLICY organization_settings_manager ON public.organization_settings FOR ALL
  USING(app.has_role('manager') OR app.has_role('admin'))
  WITH CHECK(app.has_role('manager') OR app.has_role('admin'));

DROP POLICY IF EXISTS certifications_owner_or_governance ON public.monthly_volunteer_certifications;
CREATE POLICY certifications_owner_or_governance ON public.monthly_volunteer_certifications FOR SELECT
  USING(participant_id=app.current_user_id() OR app.has_role('director') OR app.has_role('manager') OR app.has_role('admin'));
DROP POLICY IF EXISTS certifications_manager_insert ON public.monthly_volunteer_certifications;
CREATE POLICY certifications_manager_insert ON public.monthly_volunteer_certifications FOR INSERT
  WITH CHECK(app.has_role('manager') OR app.has_role('admin'));

GRANT SELECT,INSERT,UPDATE ON public.site_tickets TO cw_api;
GRANT USAGE,SELECT ON SEQUENCE public.site_tickets_id_seq TO cw_api;
GRANT SELECT,INSERT,UPDATE ON public.organization_settings TO cw_api;
GRANT SELECT,INSERT ON public.monthly_volunteer_certifications TO cw_api;

-- Directors may inspect operational tickets but cannot mutate them. Managers/admins
-- may manage them. Certification rows are append-only after issuance.
CREATE OR REPLACE FUNCTION app.prevent_certification_mutation()
RETURNS trigger LANGUAGE plpgsql SET search_path=''
AS $$
BEGIN
  RAISE EXCEPTION 'issued volunteer certifications are immutable';
END
$$;
REVOKE ALL ON FUNCTION app.prevent_certification_mutation() FROM PUBLIC;
CREATE TRIGGER monthly_certifications_immutable
  BEFORE UPDATE OR DELETE ON public.monthly_volunteer_certifications
  FOR EACH ROW EXECUTE FUNCTION app.prevent_certification_mutation();

-- Keep the column order of the original view. Count submitted activities,
-- but credit time only for the latest independent verification.
CREATE OR REPLACE VIEW public.admin_volunteer_monthly_stats
WITH (security_barrier=true, security_invoker=true) AS
WITH latest_verification AS (
  SELECT DISTINCT ON (activity_id) activity_id,outcome,verified_minutes
  FROM public.activity_verifications
  ORDER BY activity_id,created_at DESC,id DESC
)
SELECT a.participant_id AS user_id,u.display_name,
       date_trunc('month',a.started_at)::date AS reporting_month,
       count(*)::integer AS activity_count,
       sum(CASE WHEN v.outcome='confirmed' THEN COALESCE(v.verified_minutes,a.duration_minutes)
                WHEN v.outcome='partially_confirmed' THEN COALESCE(v.verified_minutes,0)
                ELSE 0 END)::integer AS total_minutes,
       sum(CASE WHEN a.category='collective_building' THEN
          CASE WHEN v.outcome='confirmed' THEN COALESCE(v.verified_minutes,a.duration_minutes)
               WHEN v.outcome='partially_confirmed' THEN COALESCE(v.verified_minutes,0) ELSE 0 END
          ELSE 0 END)::integer AS collective_building_minutes,
       count(*) FILTER (WHERE v.outcome IN ('confirmed','partially_confirmed'))::integer
         AS activities_with_verification
FROM public.activities a
JOIN public.app_users u ON u.id=a.participant_id
LEFT JOIN latest_verification v ON v.activity_id=a.id
WHERE a.record_status='submitted' AND a.participant_attested_at IS NOT NULL
GROUP BY a.participant_id,u.display_name,date_trunc('month',a.started_at)::date
HAVING count(*) FILTER (WHERE v.outcome IN ('confirmed','partially_confirmed')) > 0;

GRANT SELECT ON public.admin_volunteer_monthly_stats TO cw_api;
COMMIT;
