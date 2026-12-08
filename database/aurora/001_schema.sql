-- Aurora PostgreSQL baseline schema for CommonWealth Collective.
-- Authentication is Amazon Cognito. The API validates Cognito JWTs and sets
-- app.user_id/app.roles transaction-locally before accessing application data.
-- Direct database access is restricted to private application workloads.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE SCHEMA IF NOT EXISTS app;
REVOKE ALL ON SCHEMA app FROM PUBLIC;

CREATE TABLE public.app_users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cognito_sub text NOT NULL UNIQUE,
  display_name text NOT NULL CHECK (length(trim(display_name)) BETWEEN 1 AND 120),
  email text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.member_roles (
  user_id uuid NOT NULL REFERENCES public.app_users(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('member','reviewer','manager','director','admin')),
  assigned_at timestamptz NOT NULL DEFAULT now(),
  assigned_by uuid REFERENCES public.app_users(id) ON DELETE SET NULL,
  PRIMARY KEY(user_id,role)
);
CREATE INDEX member_roles_role_idx ON public.member_roles(role,user_id);

CREATE FUNCTION app.current_user_id() RETURNS uuid
LANGUAGE sql STABLE SET search_path = ''
AS $$ SELECT nullif(current_setting('app.user_id',true),'')::uuid $$;
CREATE FUNCTION app.current_roles() RETURNS text[]
LANGUAGE sql STABLE SET search_path = ''
AS $$ SELECT COALESCE(string_to_array(nullif(current_setting('app.roles',true),''),','),ARRAY[]::text[]) $$;
CREATE FUNCTION app.has_role(required_role text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
 SELECT EXISTS (
  SELECT 1 FROM public.member_roles mr
  WHERE mr.user_id = app.current_user_id() AND mr.role = required_role
 )
$$;
REVOKE ALL ON FUNCTION app.current_user_id() FROM PUBLIC;
REVOKE ALL ON FUNCTION app.current_roles() FROM PUBLIC;
REVOKE ALL ON FUNCTION app.has_role(text) FROM PUBLIC;
GRANT USAGE ON SCHEMA app TO cw_api;
GRANT EXECUTE ON FUNCTION app.current_user_id(),app.current_roles(),app.has_role(text) TO cw_api;

CREATE TABLE public.organizations (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 name text NOT NULL CHECK(length(trim(name)) BETWEEN 1 AND 200),
 description text, website_url text, is_active boolean NOT NULL DEFAULT true,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.activities (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 participant_id uuid NOT NULL REFERENCES public.app_users(id) ON DELETE RESTRICT,
 organization_id uuid REFERENCES public.organizations(id) ON DELETE SET NULL,
 category text NOT NULL CHECK(category IN ('mutual_aid','education','storytelling_culture','external_volunteering','community_action','collective_building','other')),
 title text NOT NULL CHECK(length(trim(title)) BETWEEN 1 AND 160),
 description text NOT NULL CHECK(length(trim(description)) BETWEEN 1 AND 5000),
 location_label text, started_at timestamptz NOT NULL, ended_at timestamptz NOT NULL,
 duration_minutes integer GENERATED ALWAYS AS ((extract(epoch FROM (ended_at-started_at))/60)::integer) STORED,
 visibility text NOT NULL DEFAULT 'private' CHECK(visibility IN ('private','members','public')),
 participant_attested_at timestamptz,
 record_status text NOT NULL DEFAULT 'draft' CHECK(record_status IN ('draft','submitted','withdrawn')),
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK(ended_at>started_at), CHECK(ended_at-started_at<=interval '24 hours'),
 CHECK(duration_minutes BETWEEN 1 AND 1440)
);
CREATE INDEX activities_participant_started_idx ON public.activities(participant_id,started_at DESC);
CREATE INDEX activities_category_started_idx ON public.activities(category,started_at DESC);
CREATE TABLE public.activity_media (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 activity_id uuid NOT NULL REFERENCES public.activities(id) ON DELETE CASCADE,
 uploaded_by uuid NOT NULL REFERENCES public.app_users(id) ON DELETE RESTRICT,
 storage_key text NOT NULL UNIQUE,
 media_type text NOT NULL CHECK(media_type IN ('image','video','document')),
 original_filename text NOT NULL, byte_size bigint NOT NULL CHECK(byte_size BETWEEN 1 AND 25000000),
 visibility text NOT NULL DEFAULT 'private' CHECK(visibility IN ('private','members','public')),
 consent_confirmed boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.activity_verifications (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 activity_id uuid NOT NULL REFERENCES public.activities(id) ON DELETE RESTRICT,
 verifier_id uuid NOT NULL REFERENCES public.app_users(id) ON DELETE RESTRICT,
 outcome text NOT NULL CHECK(outcome IN ('confirmed','partially_confirmed','unable_to_verify','disputed')),
 verified_minutes integer CHECK(verified_minutes IS NULL OR verified_minutes BETWEEN 0 AND 1440),
 note text CHECK(note IS NULL OR length(note)<=2000), created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.monthly_attestations (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 participant_id uuid NOT NULL REFERENCES public.app_users(id) ON DELETE RESTRICT,
 reporting_month date NOT NULL CHECK(extract(day FROM reporting_month)=1),
 submitted_at timestamptz NOT NULL DEFAULT now(),
 participant_statement text NOT NULL CHECK(length(trim(participant_statement)) BETWEEN 10 AND 2000),
 activity_count integer NOT NULL CHECK(activity_count>=0), total_minutes integer NOT NULL CHECK(total_minutes>=0),
 collective_building_minutes integer NOT NULL CHECK(collective_building_minutes BETWEEN 0 AND total_minutes),
 snapshot jsonb NOT NULL, UNIQUE(participant_id,reporting_month)
);
CREATE TABLE public.membership_policy_versions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), version integer NOT NULL UNIQUE CHECK(version>0),
 minimum_collective_minutes integer CHECK(minimum_collective_minutes IS NULL OR minimum_collective_minutes>=0),
 effective_from date NOT NULL, approved_at timestamptz,
 approved_by uuid REFERENCES public.app_users(id) ON DELETE RESTRICT,
 policy_text text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 CHECK((approved_at IS NULL)=(approved_by IS NULL))
);
CREATE TABLE public.membership_applications (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 applicant_id uuid NOT NULL REFERENCES public.app_users(id) ON DELETE RESTRICT,
 policy_version_id uuid REFERENCES public.membership_policy_versions(id) ON DELETE RESTRICT,
 statement text NOT NULL CHECK(length(trim(statement)) BETWEEN 10 AND 5000),
 status text NOT NULL DEFAULT 'submitted' CHECK(status IN ('draft','submitted','under_review','accepted','declined','withdrawn')),
 submitted_at timestamptz, decided_at timestamptz, decision_record text,
 created_at timestamptz NOT NULL DEFAULT now(),
 CHECK((status IN ('accepted','declined'))=(decided_at IS NOT NULL))
);
CREATE TABLE public.events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 title text NOT NULL CHECK(length(trim(title)) BETWEEN 1 AND 180),
 description text NOT NULL CHECK(length(trim(description)) BETWEEN 1 AND 5000),
 starts_at timestamptz NOT NULL, ends_at timestamptz NOT NULL,
 timezone_name text NOT NULL DEFAULT 'America/Los_Angeles',
 location_label text, visibility text NOT NULL DEFAULT 'public' CHECK(visibility IN ('members','public')),
 status text NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','published','cancelled','completed')),
 created_by uuid REFERENCES public.app_users(id) ON DELETE SET NULL,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK(ends_at>starts_at)
);
CREATE TABLE public.activity_audit_log (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 activity_id uuid NOT NULL REFERENCES public.activities(id) ON DELETE RESTRICT,
 actor_id uuid REFERENCES public.app_users(id) ON DELETE SET NULL,
 action text NOT NULL CHECK(action IN ('created','updated','submitted','withdrawn')),
 before_state jsonb, after_state jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.identity_verifications (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid NOT NULL REFERENCES public.app_users(id) ON DELETE RESTRICT,
 provider text NOT NULL DEFAULT 'credflare' CHECK(provider='credflare'),
 provider_case_id text NOT NULL UNIQUE,
 status text NOT NULL CHECK(status IN ('pending','in_progress','completed','rejected','expired','unknown')),
 created_at timestamptz NOT NULL DEFAULT now(), last_checked_at timestamptz, completed_at timestamptz
);
CREATE TABLE public.volunteer_profiles (
 user_id uuid PRIMARY KEY REFERENCES public.app_users(id) ON DELETE CASCADE,
 biography text CHECK(biography IS NULL OR length(biography)<=3000),
 interests text[] NOT NULL DEFAULT '{}', skills_offered text[] NOT NULL DEFAULT '{}',
 profile_image_key text,
 profile_visibility text NOT NULL DEFAULT 'members' CHECK(profile_visibility IN ('private','members','public')),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.volunteer_contact_private (
 user_id uuid PRIMARY KEY REFERENCES public.app_users(id) ON DELETE CASCADE,
 contact_email text, contact_phone text, contact_website text, updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.volunteer_organizations (
 user_id uuid NOT NULL REFERENCES public.app_users(id) ON DELETE CASCADE,
 organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
 relationship text NOT NULL DEFAULT 'volunteer' CHECK(relationship IN ('volunteer','organizer','staff','other')),
 public_listing boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(user_id,organization_id)
);
CREATE TABLE public.membership_qualifying_ledger (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid NOT NULL REFERENCES public.app_users(id) ON DELETE RESTRICT,
 minutes integer NOT NULL CHECK(minutes<>0 AND abs(minutes)<=100000),
 reason text NOT NULL CHECK(length(trim(reason)) BETWEEN 5 AND 2000),
 source_activity_id uuid REFERENCES public.activities(id) ON DELETE RESTRICT,
 policy_version_id uuid REFERENCES public.membership_policy_versions(id) ON DELETE RESTRICT,
 entered_by uuid NOT NULL REFERENCES public.app_users(id) ON DELETE RESTRICT,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX membership_qualifying_ledger_user_idx ON public.membership_qualifying_ledger(user_id,created_at DESC);
CREATE TABLE public.announcements (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 title text NOT NULL CHECK(length(trim(title)) BETWEEN 1 AND 180),
 body text NOT NULL CHECK(length(trim(body)) BETWEEN 1 AND 10000),
 published boolean NOT NULL DEFAULT false, publish_at timestamptz, expires_at timestamptz,
 created_by uuid NOT NULL REFERENCES public.app_users(id) ON DELETE RESTRICT,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK(expires_at IS NULL OR publish_at IS NULL OR expires_at>publish_at)
);
CREATE TABLE public.forum_categories (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), slug text NOT NULL UNIQUE,
 name text NOT NULL, description text NOT NULL, sort_order integer NOT NULL DEFAULT 0,
 is_locked boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.forum_categories(slug,name,description,sort_order) VALUES
 ('events','Events','Planning, attending, and reflecting on gatherings.',10),
 ('collective-governance','Collective structure & bylaws','Proposals and discussion about governance, structure, and bylaws.',20),
 ('organizational-development','Organizational development','How we build, sustain, and improve the Collective.',30),
 ('help-needed','Help needed','Ask the community for practical support or volunteers.',40),
 ('skills-offered','Skills offered','Offer skills, knowledge, equipment, or time.',50);
CREATE TABLE public.forum_posts (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 category_id uuid NOT NULL REFERENCES public.forum_categories(id) ON DELETE RESTRICT,
 author_id uuid NOT NULL REFERENCES public.app_users(id) ON DELETE RESTRICT,
 title text NOT NULL CHECK(length(trim(title)) BETWEEN 1 AND 180),
 body text NOT NULL CHECK(length(trim(body)) BETWEEN 1 AND 12000),
 status text NOT NULL DEFAULT 'published' CHECK(status IN ('published','hidden','removed')),
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.forum_replies (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 post_id uuid NOT NULL REFERENCES public.forum_posts(id) ON DELETE CASCADE,
 author_id uuid NOT NULL REFERENCES public.app_users(id) ON DELETE RESTRICT,
 body text NOT NULL CHECK(length(trim(body)) BETWEEN 1 AND 8000),
 status text NOT NULL DEFAULT 'published' CHECK(status IN ('published','hidden','removed')),
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.event_media (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
 storage_key text NOT NULL UNIQUE, media_type text NOT NULL CHECK(media_type IN ('image','video','document')),
 caption text, consent_confirmed boolean NOT NULL DEFAULT false,
 created_by uuid NOT NULL REFERENCES public.app_users(id) ON DELETE RESTRICT,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.meeting_notes (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), event_id uuid REFERENCES public.events(id) ON DELETE SET NULL,
 title text NOT NULL, notes_markdown text NOT NULL CHECK(length(notes_markdown)<=50000),
 visibility text NOT NULL DEFAULT 'members' CHECK(visibility IN ('members','directors','manager')),
 published_at timestamptz, created_by uuid NOT NULL REFERENCES public.app_users(id) ON DELETE RESTRICT,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.web_conferences (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), title text NOT NULL,
 starts_at timestamptz NOT NULL, ends_at timestamptz NOT NULL, provider text NOT NULL,
 join_url text NOT NULL, visibility text NOT NULL DEFAULT 'members' CHECK(visibility IN ('members','directors','manager')),
 created_by uuid NOT NULL REFERENCES public.app_users(id) ON DELETE RESTRICT,
 created_at timestamptz NOT NULL DEFAULT now(), CHECK(ends_at>starts_at)
);
CREATE TABLE public.admin_audit_log (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 actor_id uuid REFERENCES public.app_users(id) ON DELETE SET NULL,
 action text NOT NULL, target_table text NOT NULL, target_id text,
 before_state jsonb, after_state jsonb, created_at timestamptz NOT NULL DEFAULT now()
);

-- API transactions set these context values only after validating a Cognito JWT.
-- No public/browser database role is granted; the API is the only network client.
ALTER TABLE public.app_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.member_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activity_media ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activity_verifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.monthly_attestations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.membership_policy_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.membership_applications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activity_audit_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.identity_verifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.volunteer_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.volunteer_contact_private ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.volunteer_organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.membership_qualifying_ledger ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.announcements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.forum_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.forum_posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.forum_replies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_media ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.meeting_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.web_conferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_audit_log ENABLE ROW LEVEL SECURITY;

CREATE POLICY app_users_self_or_governance ON public.app_users FOR SELECT
 USING(id=app.current_user_id() OR app.has_role('director') OR app.has_role('manager') OR app.has_role('admin'));
CREATE POLICY member_roles_self_or_governance ON public.member_roles FOR SELECT
 USING(user_id=app.current_user_id() OR app.has_role('director') OR app.has_role('manager') OR app.has_role('admin'));
CREATE POLICY organizations_read ON public.organizations FOR SELECT USING(is_active OR app.has_role('manager') OR app.has_role('admin'));
CREATE POLICY activities_read ON public.activities FOR SELECT
 USING(participant_id=app.current_user_id() OR app.has_role('reviewer') OR app.has_role('director') OR app.has_role('manager') OR app.has_role('admin'));
CREATE POLICY activities_insert_owner ON public.activities FOR INSERT
 WITH CHECK(participant_id=app.current_user_id());
CREATE POLICY activities_update_owner ON public.activities FOR UPDATE
 USING(participant_id=app.current_user_id()) WITH CHECK(participant_id=app.current_user_id());
CREATE POLICY activity_verifications_read ON public.activity_verifications FOR SELECT
 USING(EXISTS(SELECT 1 FROM public.activities a WHERE a.id=activity_id AND a.participant_id=app.current_user_id())
 OR app.has_role('reviewer') OR app.has_role('director') OR app.has_role('manager') OR app.has_role('admin'));
CREATE POLICY activity_verifications_insert ON public.activity_verifications FOR INSERT
 WITH CHECK(verifier_id=app.current_user_id() AND (app.has_role('reviewer') OR app.has_role('manager') OR app.has_role('admin'))
 AND NOT EXISTS(SELECT 1 FROM public.activities a WHERE a.id=activity_id AND a.participant_id=app.current_user_id()));
CREATE POLICY profile_read ON public.volunteer_profiles FOR SELECT
 USING(user_id=app.current_user_id() OR profile_visibility='public'
 OR (profile_visibility='members' AND app.has_role('member'))
 OR app.has_role('director') OR app.has_role('manager') OR app.has_role('admin'));
CREATE POLICY profile_owner_insert ON public.volunteer_profiles FOR INSERT WITH CHECK(user_id=app.current_user_id());
CREATE POLICY profile_owner_update ON public.volunteer_profiles FOR UPDATE
 USING(user_id=app.current_user_id() OR app.has_role('manager') OR app.has_role('admin'))
 WITH CHECK(user_id=app.current_user_id() OR app.has_role('manager') OR app.has_role('admin'));
CREATE POLICY contact_private_read ON public.volunteer_contact_private FOR SELECT
 USING(user_id=app.current_user_id() OR app.has_role('director') OR app.has_role('manager') OR app.has_role('admin'));
CREATE POLICY contact_private_write ON public.volunteer_contact_private FOR ALL
 USING(user_id=app.current_user_id() OR app.has_role('manager') OR app.has_role('admin'))
 WITH CHECK(user_id=app.current_user_id() OR app.has_role('manager') OR app.has_role('admin'));
CREATE POLICY qualifying_ledger_read ON public.membership_qualifying_ledger FOR SELECT
 USING(user_id=app.current_user_id() OR app.has_role('director') OR app.has_role('manager') OR app.has_role('admin'));
CREATE POLICY qualifying_ledger_manager_insert ON public.membership_qualifying_ledger FOR INSERT
 WITH CHECK(app.has_role('manager') OR app.has_role('admin'));
CREATE POLICY announcements_read ON public.announcements FOR SELECT
 USING(published AND (publish_at IS NULL OR publish_at<=now()) AND (expires_at IS NULL OR expires_at>now()));
CREATE POLICY announcements_manage ON public.announcements FOR ALL
 USING(app.has_role('manager') OR app.has_role('admin')) WITH CHECK(app.has_role('manager') OR app.has_role('admin'));
CREATE POLICY forum_categories_member_read ON public.forum_categories FOR SELECT
 USING(app.has_role('member') OR app.has_role('director') OR app.has_role('manager') OR app.has_role('admin'));
CREATE POLICY forum_posts_read ON public.forum_posts FOR SELECT
 USING((status='published' AND app.has_role('member')) OR author_id=app.current_user_id()
 OR app.has_role('director') OR app.has_role('manager') OR app.has_role('admin'));
CREATE POLICY forum_posts_insert ON public.forum_posts FOR INSERT
 WITH CHECK(author_id=app.current_user_id() AND app.has_role('member'));
CREATE POLICY forum_posts_update ON public.forum_posts FOR UPDATE
 USING(author_id=app.current_user_id() OR app.has_role('manager') OR app.has_role('admin'))
 WITH CHECK(author_id=app.current_user_id() OR app.has_role('manager') OR app.has_role('admin'));
CREATE POLICY forum_replies_read ON public.forum_replies FOR SELECT
 USING((status='published' AND app.has_role('member')) OR author_id=app.current_user_id()
 OR app.has_role('director') OR app.has_role('manager') OR app.has_role('admin'));
CREATE POLICY forum_replies_insert ON public.forum_replies FOR INSERT
 WITH CHECK(author_id=app.current_user_id() AND app.has_role('member'));
CREATE POLICY events_read ON public.events FOR SELECT
 USING((status='published' OR (status='completed' AND visibility='public'))
 AND (visibility='public' OR app.has_role('member') OR app.has_role('director') OR app.has_role('manager') OR app.has_role('admin')));
CREATE POLICY events_manage ON public.events FOR ALL
 USING(app.has_role('manager') OR app.has_role('admin')) WITH CHECK(app.has_role('manager') OR app.has_role('admin'));
CREATE POLICY meeting_notes_read ON public.meeting_notes FOR SELECT
 USING((visibility='members' AND app.has_role('member')) OR (visibility='directors' AND app.has_role('director'))
 OR (visibility='manager' AND (app.has_role('manager') OR app.has_role('admin'))));
CREATE POLICY admin_audit_governance_read ON public.admin_audit_log FOR SELECT
 USING(app.has_role('director') OR app.has_role('manager') OR app.has_role('admin'));

-- Audit privileged mutations. Records are append-only to application roles.
CREATE FUNCTION app.audit_admin_change() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE b jsonb; a jsonb; k text;
BEGIN
 b:=CASE WHEN TG_OP IN ('UPDATE','DELETE') THEN to_jsonb(OLD) ELSE NULL END;
 a:=CASE WHEN TG_OP IN ('INSERT','UPDATE') THEN to_jsonb(NEW) ELSE NULL END;
 k:=COALESCE(a->>'id',b->>'id',a->>'user_id',b->>'user_id');
 INSERT INTO public.admin_audit_log(actor_id,action,target_table,target_id,before_state,after_state)
 VALUES(app.current_user_id(),lower(TG_OP),TG_TABLE_NAME,k,b,a);
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION app.audit_admin_change() FROM PUBLIC;
CREATE TRIGGER audit_profile AFTER INSERT OR UPDATE OR DELETE ON public.volunteer_profiles
 FOR EACH ROW EXECUTE FUNCTION app.audit_admin_change();
CREATE TRIGGER audit_contact AFTER INSERT OR UPDATE OR DELETE ON public.volunteer_contact_private
 FOR EACH ROW EXECUTE FUNCTION app.audit_admin_change();
CREATE TRIGGER audit_ledger AFTER INSERT ON public.membership_qualifying_ledger
 FOR EACH ROW EXECUTE FUNCTION app.audit_admin_change();
CREATE TRIGGER audit_posts AFTER INSERT OR UPDATE OR DELETE ON public.forum_posts
 FOR EACH ROW EXECUTE FUNCTION app.audit_admin_change();
CREATE TRIGGER audit_events AFTER INSERT OR UPDATE OR DELETE ON public.events
 FOR EACH ROW EXECUTE FUNCTION app.audit_admin_change();

-- Restrict the API login to DML; use a separate migration principal for DDL.
GRANT SELECT,INSERT,UPDATE,DELETE ON ALL TABLES IN SCHEMA public TO cw_api;
GRANT USAGE,SELECT ON ALL SEQUENCES IN SCHEMA public TO cw_api;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT,INSERT,UPDATE,DELETE ON TABLES TO cw_api;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE,SELECT ON SEQUENCES TO cw_api;
COMMIT;
