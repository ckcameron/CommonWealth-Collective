BEGIN;
-- Separate from member-only notes and joining URLs; never copy private records.
CREATE TABLE public.meeting_archive (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 meeting_date date NOT NULL,
 title text NOT NULL CHECK(char_length(title) BETWEEN 1 AND 180),
 agenda text NOT NULL CHECK(char_length(agenda) BETWEEN 1 AND 12000),
 minutes text NOT NULL CHECK(char_length(minutes)<=80000),
 transcript text NOT NULL CHECK(char_length(transcript)<=120000),
 recording_url text CHECK(recording_url IS NULL OR char_length(recording_url)<=2048),
 is_test boolean NOT NULL,
 state text NOT NULL DEFAULT 'draft' CHECK(state IN ('draft','published','retracted')),
 created_by uuid NOT NULL REFERENCES public.app_users(id),
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 published_at timestamptz,
 published_by uuid REFERENCES public.app_users(id),
 retracted_at timestamptz,
 CHECK(state<>'published' OR (published_at IS NOT NULL AND published_by IS NOT NULL
   AND length(trim(minutes))>0 AND length(trim(transcript))>0))
);
CREATE INDEX meeting_archive_public_idx ON public.meeting_archive(is_test,meeting_date DESC,id DESC) WHERE state='published';
ALTER TABLE public.meeting_archive ENABLE ROW LEVEL SECURITY;
CREATE POLICY archive_public_read ON public.meeting_archive FOR SELECT USING(state='published');
CREATE POLICY archive_governance_read ON public.meeting_archive FOR SELECT
 USING(app.has_role('manager') OR app.has_role('admin') OR app.has_role('director'));
CREATE POLICY archive_manager_insert ON public.meeting_archive FOR INSERT
 WITH CHECK((app.has_role('manager') OR app.has_role('admin')) AND created_by=app.current_user_id() AND state='draft');
CREATE POLICY archive_manager_update ON public.meeting_archive FOR UPDATE
 USING(app.has_role('manager') OR app.has_role('admin'))
 WITH CHECK(app.has_role('manager') OR app.has_role('admin'));
REVOKE ALL ON public.meeting_archive FROM cw_api;
GRANT SELECT, INSERT, UPDATE ON public.meeting_archive TO cw_api;
-- Audit state transitions without duplicating transcript or minutes in audit logs.
CREATE FUNCTION app.audit_meeting_archive_change() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 INSERT INTO public.admin_audit_log(actor_id,action,target_table,target_id,before_state,after_state)
 VALUES(app.current_user_id(),lower(TG_OP),TG_TABLE_NAME,NEW.id::text,
 CASE WHEN TG_OP='UPDATE' THEN jsonb_build_object('state',OLD.state,'updated_at',OLD.updated_at) ELSE NULL END,
 jsonb_build_object('state',NEW.state,'updated_at',NEW.updated_at,'is_test',NEW.is_test));
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION app.audit_meeting_archive_change() FROM PUBLIC;
CREATE TRIGGER audit_meeting_archive AFTER INSERT OR UPDATE ON public.meeting_archive
 FOR EACH ROW EXECUTE FUNCTION app.audit_meeting_archive_change();
COMMIT;
