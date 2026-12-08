-- Volunteer profiles, community forums, announcements, and administrative records.
-- This migration intentionally keeps contact data private and treats qualifying
-- time as a reviewed ledger, separate from participant-reported activity totals.
BEGIN;

CREATE TABLE volunteer_profiles (
  user_id uuid PRIMARY KEY REFERENCES app_users(id) ON DELETE CASCADE,
  biography text CHECK (biography IS NULL OR length(biography) <= 3000),
  interests text[] NOT NULL DEFAULT '{}',
  skills_offered text[] NOT NULL DEFAULT '{}',
  profile_image_key text,
  profile_visibility text NOT NULL DEFAULT 'members'
    CHECK (profile_visibility IN ('private','members','public')),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Contact information is deliberately isolated from discoverable profile fields.
CREATE TABLE volunteer_contact_private (
  user_id uuid PRIMARY KEY REFERENCES app_users(id) ON DELETE CASCADE,
  contact_email text,
  contact_phone text,
  contact_website text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE volunteer_organizations (
  user_id uuid NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  relationship text NOT NULL DEFAULT 'volunteer'
    CHECK (relationship IN ('volunteer','organizer','staff','other')),
  public_listing boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, organization_id)
);

-- Positive and negative adjustments are append-only, attributed ledger entries.
-- The running total is derived; it is never a user-editable profile field.
CREATE TABLE membership_qualifying_ledger (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES app_users(id) ON DELETE RESTRICT,
  minutes integer NOT NULL CHECK (minutes <> 0 AND abs(minutes) <= 100000),
  reason text NOT NULL CHECK (length(trim(reason)) BETWEEN 5 AND 2000),
  source_activity_id uuid REFERENCES activities(id) ON DELETE RESTRICT,
  policy_version_id uuid REFERENCES membership_policy_versions(id) ON DELETE RESTRICT,
  entered_by uuid NOT NULL REFERENCES app_users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX membership_qualifying_ledger_user_idx
  ON membership_qualifying_ledger(user_id, created_at DESC);

CREATE TABLE announcements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 180),
  body text NOT NULL CHECK (length(trim(body)) BETWEEN 1 AND 10000),
  published boolean NOT NULL DEFAULT false,
  publish_at timestamptz,
  expires_at timestamptz,
  created_by uuid NOT NULL REFERENCES app_users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (expires_at IS NULL OR publish_at IS NULL OR expires_at > publish_at)
);
CREATE INDEX announcements_published_idx ON announcements(publish_at DESC)
  WHERE published = true;

CREATE TABLE forum_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  name text NOT NULL,
  description text NOT NULL,
  sort_order integer NOT NULL DEFAULT 0,
  is_locked boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO forum_categories(slug,name,description,sort_order) VALUES
 ('events','Events','Planning, attending, and reflecting on gatherings.',10),
 ('collective-governance','Collective structure & bylaws','Proposals and discussion about governance, structure, and bylaws.',20),
 ('organizational-development','Organizational development','How we build, sustain, and improve the Collective.',30),
 ('help-needed','Help needed','Ask the community for practical support or volunteers.',40),
 ('skills-offered','Skills offered','Offer skills, knowledge, equipment, or time.',50);

CREATE TABLE forum_posts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id uuid NOT NULL REFERENCES forum_categories(id) ON DELETE RESTRICT,
  author_id uuid NOT NULL REFERENCES app_users(id) ON DELETE RESTRICT,
  title text NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 180),
  body text NOT NULL CHECK (length(trim(body)) BETWEEN 1 AND 12000),
  status text NOT NULL DEFAULT 'published'
    CHECK (status IN ('published','hidden','removed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX forum_posts_category_created_idx ON forum_posts(category_id,created_at DESC);

CREATE TABLE forum_replies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id uuid NOT NULL REFERENCES forum_posts(id) ON DELETE CASCADE,
  author_id uuid NOT NULL REFERENCES app_users(id) ON DELETE RESTRICT,
  body text NOT NULL CHECK (length(trim(body)) BETWEEN 1 AND 8000),
  status text NOT NULL DEFAULT 'published'
    CHECK (status IN ('published','hidden','removed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX forum_replies_post_created_idx ON forum_replies(post_id,created_at);

CREATE TABLE event_media (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  storage_key text NOT NULL UNIQUE,
  media_type text NOT NULL CHECK (media_type IN ('image','video','document')),
  caption text,
  consent_confirmed boolean NOT NULL DEFAULT false,
  created_by uuid NOT NULL REFERENCES app_users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE meeting_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid REFERENCES events(id) ON DELETE SET NULL,
  title text NOT NULL,
  notes_markdown text NOT NULL CHECK (length(notes_markdown) <= 50000),
  visibility text NOT NULL DEFAULT 'members'
    CHECK (visibility IN ('members','directors','manager')),
  published_at timestamptz,
  created_by uuid NOT NULL REFERENCES app_users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE web_conferences (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  provider text NOT NULL,
  join_url text NOT NULL,
  visibility text NOT NULL DEFAULT 'members'
    CHECK (visibility IN ('members','directors','manager')),
  created_by uuid NOT NULL REFERENCES app_users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_at > starts_at)
);

CREATE TABLE admin_audit_log (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_id uuid REFERENCES app_users(id) ON DELETE SET NULL,
  action text NOT NULL,
  target_table text NOT NULL,
  target_id text,
  before_state jsonb,
  after_state jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- All new tables use RLS. Public-facing content is limited to explicitly
-- published records. Profiles are visible according to each owner's setting.
ALTER TABLE volunteer_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE volunteer_organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE volunteer_contact_private ENABLE ROW LEVEL SECURITY;
ALTER TABLE membership_qualifying_ledger ENABLE ROW LEVEL SECURITY;
ALTER TABLE announcements ENABLE ROW LEVEL SECURITY;
ALTER TABLE forum_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE forum_posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE forum_replies ENABLE ROW LEVEL SECURITY;
ALTER TABLE event_media ENABLE ROW LEVEL SECURITY;
ALTER TABLE meeting_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE web_conferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE admin_audit_log ENABLE ROW LEVEL SECURITY;

CREATE POLICY profile_read ON volunteer_profiles FOR SELECT TO authenticated
USING (
 user_id = auth.uid()
 OR (profile_visibility = 'public')
 OR (profile_visibility = 'members' AND public.has_collective_role('member'))
 OR public.has_collective_role('manager')
 OR public.has_collective_role('admin')
 OR public.has_collective_role('director')
);
CREATE POLICY profile_owner_insert ON volunteer_profiles FOR INSERT TO authenticated
WITH CHECK (user_id = auth.uid());
CREATE POLICY profile_owner_update ON volunteer_profiles FOR UPDATE TO authenticated
USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE POLICY profile_admin_update ON volunteer_profiles FOR UPDATE TO authenticated
USING (public.has_collective_role('manager') OR public.has_collective_role('admin'))
WITH CHECK (public.has_collective_role('manager') OR public.has_collective_role('admin'));

CREATE POLICY volunteer_contact_owner_read ON volunteer_contact_private FOR SELECT TO authenticated
USING (user_id = auth.uid() OR public.has_collective_role('director')
 OR public.has_collective_role('manager') OR public.has_collective_role('admin'));
CREATE POLICY volunteer_contact_owner_insert ON volunteer_contact_private FOR INSERT TO authenticated
WITH CHECK (user_id = auth.uid());
CREATE POLICY volunteer_contact_owner_update ON volunteer_contact_private FOR UPDATE TO authenticated
USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE POLICY volunteer_contact_admin_update ON volunteer_contact_private FOR UPDATE TO authenticated
USING (public.has_collective_role('manager') OR public.has_collective_role('admin'))
WITH CHECK (public.has_collective_role('manager') OR public.has_collective_role('admin'));

CREATE POLICY volunteer_org_read ON volunteer_organizations FOR SELECT TO authenticated
USING (user_id = auth.uid() OR public.has_collective_role('member')
 OR public.has_collective_role('manager') OR public.has_collective_role('admin')
 OR public.has_collective_role('director'));
CREATE POLICY volunteer_org_owner_manage ON volunteer_organizations FOR ALL TO authenticated
USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

CREATE POLICY qualifying_ledger_owner_or_governance_read
ON membership_qualifying_ledger FOR SELECT TO authenticated
USING (user_id = auth.uid() OR public.has_collective_role('manager')
 OR public.has_collective_role('admin') OR public.has_collective_role('director'));
CREATE POLICY qualifying_ledger_manager_insert
ON membership_qualifying_ledger FOR INSERT TO authenticated
WITH CHECK (public.has_collective_role('manager') OR public.has_collective_role('admin'));
-- Directors deliberately have read-only access to this ledger.

CREATE POLICY announcements_public_read ON announcements FOR SELECT TO anon,authenticated
USING (published = true AND (publish_at IS NULL OR publish_at <= now())
 AND (expires_at IS NULL OR expires_at > now()));
CREATE POLICY announcements_admin_manage ON announcements FOR ALL TO authenticated
USING (public.has_collective_role('manager') OR public.has_collective_role('admin'))
WITH CHECK (public.has_collective_role('manager') OR public.has_collective_role('admin'));

CREATE POLICY forum_categories_read ON forum_categories FOR SELECT TO authenticated
USING (public.has_collective_role('member') OR public.has_collective_role('manager')
 OR public.has_collective_role('admin') OR public.has_collective_role('director'));
CREATE POLICY forum_posts_member_read ON forum_posts FOR SELECT TO authenticated
USING ((status = 'published' AND public.has_collective_role('member'))
 OR author_id = auth.uid() OR public.has_collective_role('manager')
 OR public.has_collective_role('admin') OR public.has_collective_role('director'));
CREATE POLICY forum_posts_member_insert ON forum_posts FOR INSERT TO authenticated
WITH CHECK (author_id = auth.uid() AND public.has_collective_role('member'));
CREATE POLICY forum_posts_author_update ON forum_posts FOR UPDATE TO authenticated
USING (author_id = auth.uid()) WITH CHECK (author_id = auth.uid());
CREATE POLICY forum_posts_moderator_update ON forum_posts FOR UPDATE TO authenticated
USING (public.has_collective_role('manager') OR public.has_collective_role('admin'))
WITH CHECK (public.has_collective_role('manager') OR public.has_collective_role('admin'));
CREATE POLICY forum_replies_member_read ON forum_replies FOR SELECT TO authenticated
USING ((status = 'published' AND public.has_collective_role('member'))
 OR author_id = auth.uid() OR public.has_collective_role('manager')
 OR public.has_collective_role('admin') OR public.has_collective_role('director'));
CREATE POLICY forum_replies_member_insert ON forum_replies FOR INSERT TO authenticated
WITH CHECK (author_id = auth.uid() AND public.has_collective_role('member'));
CREATE POLICY forum_replies_author_update ON forum_replies FOR UPDATE TO authenticated
USING (author_id = auth.uid()) WITH CHECK (author_id = auth.uid());
CREATE POLICY forum_replies_moderator_update ON forum_replies FOR UPDATE TO authenticated
USING (public.has_collective_role('manager') OR public.has_collective_role('admin'))
WITH CHECK (public.has_collective_role('manager') OR public.has_collective_role('admin'));

CREATE POLICY event_media_read ON event_media FOR SELECT TO anon,authenticated
USING (EXISTS (SELECT 1 FROM events e WHERE e.id = event_id
 AND e.status = 'completed' AND e.visibility = 'public'));
CREATE POLICY event_media_manager_manage ON event_media FOR ALL TO authenticated
USING (public.has_collective_role('manager') OR public.has_collective_role('admin'))
WITH CHECK (public.has_collective_role('manager') OR public.has_collective_role('admin'));

CREATE POLICY meeting_notes_read ON meeting_notes FOR SELECT TO authenticated
USING ((visibility = 'members' AND public.has_collective_role('member'))
 OR (visibility = 'directors' AND public.has_collective_role('director'))
 OR public.has_collective_role('manager') OR public.has_collective_role('admin'));
CREATE POLICY meeting_notes_manager_manage ON meeting_notes FOR ALL TO authenticated
USING (public.has_collective_role('manager') OR public.has_collective_role('admin'))
WITH CHECK (public.has_collective_role('manager') OR public.has_collective_role('admin'));

CREATE POLICY web_conferences_read ON web_conferences FOR SELECT TO authenticated
USING ((visibility = 'members' AND public.has_collective_role('member'))
 OR (visibility = 'directors' AND public.has_collective_role('director'))
 OR public.has_collective_role('manager') OR public.has_collective_role('admin'));
CREATE POLICY web_conferences_manager_manage ON web_conferences FOR ALL TO authenticated
USING (public.has_collective_role('manager') OR public.has_collective_role('admin'))
WITH CHECK (public.has_collective_role('manager') OR public.has_collective_role('admin'));

CREATE POLICY admin_audit_director_read ON admin_audit_log FOR SELECT TO authenticated
USING (public.has_collective_role('director') OR public.has_collective_role('manager')
 OR public.has_collective_role('admin'));

GRANT SELECT, INSERT, UPDATE ON volunteer_profiles, volunteer_organizations, volunteer_contact_private TO authenticated;
GRANT SELECT, INSERT ON membership_qualifying_ledger TO authenticated;
GRANT SELECT ON announcements TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON announcements TO authenticated;
GRANT SELECT, INSERT, UPDATE ON forum_categories, forum_posts, forum_replies TO authenticated;
GRANT SELECT, INSERT, UPDATE ON event_media, meeting_notes, web_conferences TO authenticated;
GRANT SELECT ON admin_audit_log TO authenticated;
GRANT USAGE, SELECT ON SEQUENCE admin_audit_log_id_seq TO authenticated;

COMMIT;
