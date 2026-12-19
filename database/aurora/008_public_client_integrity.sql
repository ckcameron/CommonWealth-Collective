-- The community forums include volunteers who have not yet qualified for formal
-- membership. Governance categories remain members-only, with governance
-- personnel able to read them. Role grants remain out of the client's hands.
BEGIN;
DROP POLICY IF EXISTS forum_categories_member_read ON public.forum_categories;
CREATE POLICY forum_categories_member_read ON public.forum_categories FOR SELECT USING (
  app.has_role('member') OR app.has_role('manager') OR app.has_role('director') OR app.has_role('admin')
  OR (app.current_user_id() IS NOT NULL AND slug IN ('events','help-needed','skills-offered'))
);
DROP POLICY IF EXISTS forum_posts_read ON public.forum_posts;
CREATE POLICY forum_posts_read ON public.forum_posts FOR SELECT USING (
  (status='published' AND EXISTS(SELECT 1 FROM public.forum_categories c WHERE c.id=category_id))
  OR author_id=app.current_user_id()
  OR app.has_role('manager') OR app.has_role('director') OR app.has_role('admin')
);
DROP POLICY IF EXISTS forum_posts_insert ON public.forum_posts;
CREATE POLICY forum_posts_insert ON public.forum_posts FOR INSERT WITH CHECK (
  author_id=app.current_user_id() AND EXISTS (
    SELECT 1 FROM public.forum_categories c WHERE c.id=category_id AND NOT c.is_locked
    AND (app.has_role('member') OR c.slug IN ('events','help-needed','skills-offered'))
  )
);
DROP POLICY IF EXISTS forum_replies_read ON public.forum_replies;
CREATE POLICY forum_replies_read ON public.forum_replies FOR SELECT USING (
  (status='published' AND EXISTS(SELECT 1 FROM public.forum_posts p WHERE p.id=post_id AND p.status='published'))
  OR author_id=app.current_user_id()
  OR app.has_role('manager') OR app.has_role('director') OR app.has_role('admin')
);
DROP POLICY IF EXISTS forum_replies_insert ON public.forum_replies;
CREATE POLICY forum_replies_insert ON public.forum_replies FOR INSERT WITH CHECK (
  author_id=app.current_user_id() AND EXISTS (
    SELECT 1 FROM public.forum_posts p JOIN public.forum_categories c ON c.id=p.category_id
    WHERE p.id=post_id AND p.status='published' AND NOT c.is_locked
    AND (app.has_role('member') OR c.slug IN ('events','help-needed','skills-offered'))
  )
);

-- A submitted record must contain a participant affirmation and be in the past.
-- A previously submitted row cannot silently become a draft via a direct query.
ALTER TABLE public.activities ADD CONSTRAINT cw_activity_submission_affirmed
  CHECK (record_status NOT IN ('submitted') OR (
    participant_attested_at IS NOT NULL AND participant_legal_attestation IS NOT NULL
    AND length(trim(participant_legal_attestation))>=40 AND ended_at<=participant_attested_at
  ));
COMMIT;
