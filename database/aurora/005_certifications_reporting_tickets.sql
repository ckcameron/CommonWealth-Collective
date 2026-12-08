-- Monthly volunteer certification, explicit participant declaration, admin reporting, and issue tracking.
-- The signature artwork is an organization-controlled private object. No signature is fabricated.
BEGIN;

ALTER TABLE public.activities
  ADD COLUMN IF NOT EXISTS participant_legal_attestation text,
  ADD COLUMN IF NOT EXISTS participant_attested_ip_hash text,
  ADD COLUMN IF NOT EXISTS participant_attested_user_agent text;

ALTER TABLE public.activities
  ADD CONSTRAINT activities_legal_attestation_required_when_submitted
  CHECK (record_status <> 'submitted' OR
    (participant_attested_at IS NOT NULL AND participant_legal_attestation IS NOT NULL
     AND length(trim(participant_legal_attestation)) >= 40));

CREATE TABLE public.organization_settings (
  setting_key text PRIMARY KEY,
  setting_value jsonb NOT NULL,
  updated_by uuid REFERENCES public.app_users(id) ON DELETE RESTRICT,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Set this only after uploading the founder's actual signature image to private,
-- encrypted object storage. The API resolves the key to a short-lived URL.
INSERT INTO public.organization_settings(setting_key,setting_value)
VALUES ('monthly_certification_signer',
  jsonb_build_object('name','CK Cameron','title','Founder and Executive Director',
                     'signature_object_key',NULL,'signature_asset_status','not_configured'))
ON CONFLICT(setting_key) DO NOTHING;

CREATE TABLE public.monthly_volunteer_certifications (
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
  signature_object_key text,
  signature_sha256 text,
  issued_at timestamptz NOT NULL DEFAULT now(),
  issued_by uuid REFERENCES public.app_users(id) ON DELETE RESTRICT,
  status text NOT NULL DEFAULT 'issued' CHECK(status IN ('issued','voided')),
  void_reason text,
  UNIQUE(participant_id,reporting_month),
  CHECK((status='voided')=(void_reason IS NOT NULL))
);

CREATE TABLE public.site_tickets (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  ticket_key text GENERATED ALWAYS AS ('CWC-' || lpad(id::text,6,'0')) STORED UNIQUE,
  reporter_id uuid REFERENCES public.app_users(id) ON DELETE SET NULL,
  reporter_email text,
  category text NOT NULL CHECK(category IN ('bug','task','content','security','accessibility')),
  title text NOT NULL CHECK(length(trim(title)) BETWEEN 5 AND 180),
  description text NOT NULL CHECK(length(trim(description)) BETWEEN 10 AND 10000),
  status text NOT NULL DEFAULT 'open' CHECK(status IN ('open','triaged','in_progress','blocked','resolved','closed')),
  priority text NOT NULL DEFAULT 'normal' CHECK(priority IN ('low','normal','high','urgent')),
  assigned_to uuid REFERENCES public.app_users(id) ON DELETE SET NULL,
  public_visible boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz
);
CREATE INDEX site_tickets_status_priority_idx ON public.site_tickets(status,priority,created_at);
CREATE TABLE public.site_ticket_comments (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  ticket_id bigint NOT NULL REFERENCES public.site_tickets(id) ON DELETE CASCADE,
  author_id uuid REFERENCES public.app_users(id) ON DELETE SET NULL,
  body text NOT NULL CHECK(length(trim(body)) BETWEEN 1 AND 5000),
  internal_note boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.monthly_volunteer_certifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organization_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.site_tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.site_ticket_comments ENABLE ROW LEVEL SECURITY;

CREATE POLICY certifications_owner_or_governance ON public.monthly_volunteer_certifications
 FOR SELECT USING(participant_id=app.current_user_id() OR app.has_role('director')
   OR app.has_role('manager') OR app.has_role('admin'));
CREATE POLICY certifications_manager_issue ON public.monthly_volunteer_certifications
 FOR INSERT WITH CHECK(app.has_role('manager') OR app.has_role('admin'));
CREATE POLICY certifications_manager_void ON public.monthly_volunteer_certifications
 FOR UPDATE USING(app.has_role('manager') OR app.has_role('admin'))
 WITH CHECK(app.has_role('manager') OR app.has_role('admin'));
CREATE POLICY organization_settings_governance_read ON public.organization_settings
 FOR SELECT USING(app.has_role('director') OR app.has_role('manager') OR app.has_role('admin'));
CREATE POLICY organization_settings_manager_write ON public.organization_settings
 FOR ALL USING(app.has_role('manager') OR app.has_role('admin'))
 WITH CHECK(app.has_role('manager') OR app.has_role('admin'));
CREATE POLICY tickets_reporter_or_governance_read ON public.site_tickets
 FOR SELECT USING(reporter_id=app.current_user_id() OR app.has_role('director')
   OR app.has_role('manager') OR app.has_role('admin') OR public_visible);
CREATE POLICY tickets_member_create ON public.site_tickets
 FOR INSERT WITH CHECK(reporter_id=app.current_user_id() OR reporter_id IS NULL);
CREATE POLICY tickets_manager_update ON public.site_tickets
 FOR UPDATE USING(app.has_role('manager') OR app.has_role('admin'))
 WITH CHECK(app.has_role('manager') OR app.has_role('admin'));
CREATE POLICY ticket_comments_read ON public.site_ticket_comments
 FOR SELECT USING((NOT internal_note AND EXISTS(
   SELECT 1 FROM public.site_tickets t WHERE t.id=ticket_id
    AND (t.reporter_id=app.current_user_id() OR t.public_visible)))
   OR app.has_role('director') OR app.has_role('manager') OR app.has_role('admin'));
CREATE POLICY ticket_comments_create ON public.site_ticket_comments
 FOR INSERT WITH CHECK(author_id=app.current_user_id());
CREATE POLICY ticket_comments_manager_update ON public.site_ticket_comments
 FOR UPDATE USING(app.has_role('manager') OR app.has_role('admin'))
 WITH CHECK(app.has_role('manager') OR app.has_role('admin'));

-- Admin-only reporting view. It intentionally excludes contact data and raw narratives.
CREATE VIEW public.admin_volunteer_monthly_stats
WITH (security_barrier=true, security_invoker=true) AS
SELECT a.participant_id AS user_id, u.display_name,
       date_trunc('month',a.started_at)::date AS reporting_month,
       count(*)::integer AS activity_count,
       sum(a.duration_minutes)::integer AS total_minutes,
       sum(a.duration_minutes) FILTER (WHERE a.category='collective_building')::integer
         AS collective_building_minutes,
       count(*) FILTER (WHERE EXISTS (
         SELECT 1 FROM public.activity_verifications v
         WHERE v.activity_id=a.id AND v.outcome IN ('confirmed','partially_confirmed')
       ))::integer AS activities_with_verification
FROM public.activities a
JOIN public.app_users u ON u.id=a.participant_id
WHERE a.record_status='submitted' AND a.participant_attested_at IS NOT NULL
GROUP BY a.participant_id,u.display_name,date_trunc('month',a.started_at)::date;

REVOKE ALL ON public.admin_volunteer_monthly_stats FROM PUBLIC;
GRANT SELECT ON public.admin_volunteer_monthly_stats TO cw_api;

-- Audit ticket changes and certification issuance/voiding.
CREATE TRIGGER audit_site_tickets AFTER INSERT OR UPDATE ON public.site_tickets
 FOR EACH ROW EXECUTE FUNCTION app.audit_admin_change();
CREATE TRIGGER audit_certifications AFTER INSERT OR UPDATE ON public.monthly_volunteer_certifications
 FOR EACH ROW EXECUTE FUNCTION app.audit_admin_change();

GRANT SELECT,INSERT,UPDATE,DELETE ON public.organization_settings,
 public.monthly_volunteer_certifications,public.site_tickets,public.site_ticket_comments TO cw_api;
GRANT USAGE,SELECT ON SEQUENCE public.site_tickets_id_seq,
 public.site_ticket_comments_id_seq TO cw_api;
COMMIT;
