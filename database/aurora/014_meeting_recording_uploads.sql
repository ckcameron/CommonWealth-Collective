BEGIN;
-- Never store presigned URLs. Each archive entry has an optional active upload;
-- the verified S3 version is immutable for the public record.
CREATE TABLE public.meeting_archive_recordings (
 archive_id uuid PRIMARY KEY REFERENCES public.meeting_archive(id),
 storage_key text NOT NULL UNIQUE CHECK(storage_key ~ '^meeting-archive/(test|production)/[0-9a-f-]{36}$'),
 content_type text NOT NULL CHECK(content_type IN ('video/mp4','video/webm','audio/mp4','audio/mpeg','audio/ogg','audio/wav','audio/webm')),
 size_bytes integer NOT NULL CHECK(size_bytes BETWEEN 1 AND 524288000),
 version_id text CHECK(version_id IS NULL OR (length(version_id) BETWEEN 1 AND 1024 AND version_id<>'null')),
 upload_requested_at timestamptz NOT NULL DEFAULT now(),
 verified_at timestamptz,
 CHECK((version_id IS NULL)=(verified_at IS NULL))
);
ALTER TABLE public.meeting_archive_recordings ENABLE ROW LEVEL SECURITY;
CREATE POLICY archive_recording_public_read ON public.meeting_archive_recordings FOR SELECT
 USING(version_id IS NOT NULL AND EXISTS (
 SELECT 1 FROM public.meeting_archive a WHERE a.id=archive_id AND a.state='published'));
CREATE POLICY archive_recording_private_read ON public.meeting_archive_recordings FOR SELECT
 USING(app.has_role('manager') OR app.has_role('admin') OR app.has_role('director'));
CREATE POLICY archive_recording_manager_write ON public.meeting_archive_recordings FOR ALL
 USING((app.has_role('manager') OR app.has_role('admin')) AND EXISTS(
 SELECT 1 FROM public.meeting_archive a WHERE a.id=archive_id AND a.state='draft'))
 WITH CHECK((app.has_role('manager') OR app.has_role('admin')) AND EXISTS(
 SELECT 1 FROM public.meeting_archive a WHERE a.id=archive_id AND a.state='draft'));
REVOKE ALL ON public.meeting_archive_recordings FROM cw_api;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.meeting_archive_recordings TO cw_api;
CREATE FUNCTION app.audit_meeting_recording_change() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE old_data jsonb; new_data jsonb;
BEGIN
 IF TG_OP<>'INSERT' THEN old_data:=jsonb_build_object('size_bytes',OLD.size_bytes,'content_type',OLD.content_type,'verified_at',OLD.verified_at); END IF;
 IF TG_OP<>'DELETE' THEN new_data:=jsonb_build_object('size_bytes',NEW.size_bytes,'content_type',NEW.content_type,'verified_at',NEW.verified_at); END IF;
 INSERT INTO public.admin_audit_log(actor_id,action,target_table,target_id,before_state,after_state)
 VALUES(app.current_user_id(),lower(TG_OP),TG_TABLE_NAME,CASE WHEN TG_OP='DELETE' THEN OLD.archive_id ELSE NEW.archive_id END::text,old_data,new_data);
 IF TG_OP='DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
END $$;
REVOKE ALL ON FUNCTION app.audit_meeting_recording_change() FROM PUBLIC;
CREATE TRIGGER audit_meeting_recording AFTER INSERT OR UPDATE OR DELETE ON public.meeting_archive_recordings
 FOR EACH ROW EXECUTE FUNCTION app.audit_meeting_recording_change();
COMMIT;
