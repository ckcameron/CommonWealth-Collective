BEGIN;
ALTER TABLE public.forum_posts
 ADD COLUMN exchange_kind text NOT NULL DEFAULT 'discussion' CHECK(exchange_kind IN ('discussion','skill_offer','volunteer_need','organization_need')),
 ADD COLUMN organization_label text CHECK(char_length(trim(organization_label)) BETWEEN 1 AND 200),
 ADD COLUMN organization_id uuid REFERENCES public.organizations(id) ON DELETE RESTRICT,
 ADD COLUMN skill_role text CHECK(char_length(trim(skill_role)) BETWEEN 1 AND 160),
 ADD COLUMN location_label text CHECK(char_length(trim(location_label)) BETWEEN 1 AND 160),
 ADD COLUMN activity_date date,
 ADD COLUMN closed_at timestamptz,
 ADD CONSTRAINT exchange_metadata_scope CHECK(exchange_kind<>'discussion' OR (organization_label IS NULL AND organization_id IS NULL AND skill_role IS NULL AND location_label IS NULL AND activity_date IS NULL AND closed_at IS NULL)),
 ADD CONSTRAINT exchange_org_claim CHECK(organization_id IS NULL OR (exchange_kind='organization_need' AND organization_label IS NOT NULL)),
 ADD CONSTRAINT exchange_org_label CHECK(exchange_kind<>'organization_need' OR organization_label IS NOT NULL),
 ADD CONSTRAINT exchange_role_required CHECK(exchange_kind='discussion' OR skill_role IS NOT NULL);
CREATE INDEX exchange_feed ON public.forum_posts(category_id,exchange_kind,created_at DESC,id DESC) WHERE status='published';
DROP POLICY forum_replies_insert ON public.forum_replies;
CREATE POLICY forum_replies_insert ON public.forum_replies FOR INSERT WITH CHECK (
 author_id=app.current_user_id() AND EXISTS(
 SELECT 1 FROM public.forum_posts p JOIN public.forum_categories c ON c.id=p.category_id
 WHERE p.id=post_id AND p.status='published' AND p.closed_at IS NULL AND NOT c.is_locked
 AND (app.has_role('member') OR c.slug IN ('events','help-needed','skills-offered'))));
COMMIT;
