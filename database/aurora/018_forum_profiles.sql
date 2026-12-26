BEGIN;
-- No historical profile is opted in merely because it had a visibility
-- preference before the forum profile feature existed.
ALTER TABLE public.volunteer_profiles
 ADD COLUMN forum_display_name text CHECK (char_length(forum_display_name) BETWEEN 1 AND 120),
 ADD COLUMN forum_consent_at timestamptz,
 ADD CONSTRAINT forum_profile_consent CHECK (
 (forum_consent_at IS NULL AND forum_display_name IS NULL) OR
 (forum_consent_at IS NOT NULL AND forum_display_name IS NOT NULL AND profile_visibility IN ('members','public')));
-- A manager's legitimate profile-edit authority is not the owner's
-- permission to publish edited text. Also reject a direct non-owner attempt
-- to grant consent, and withdraw if an owner edits shared fields without
-- renewing the affirmative consent timestamp.
CREATE FUNCTION app.guard_forum_profile_consent() RETURNS trigger
LANGUAGE plpgsql SET search_path='' AS $$
DECLARE
  owner_write boolean := app.current_user_id() IS NOT DISTINCT FROM NEW.user_id;
  shared_changed boolean;
  consent_changed boolean;
BEGIN
 IF TG_OP='INSERT' THEN
   IF NOT owner_write THEN
     NEW.forum_consent_at := NULL;
     NEW.forum_display_name := NULL;
   END IF;
   RETURN NEW;
 END IF;
 shared_changed := ROW(NEW.biography,NEW.interests,NEW.skills_offered,NEW.profile_visibility,NEW.forum_display_name)
   IS DISTINCT FROM ROW(OLD.biography,OLD.interests,OLD.skills_offered,OLD.profile_visibility,OLD.forum_display_name);
 consent_changed := NEW.forum_consent_at IS DISTINCT FROM OLD.forum_consent_at;
 IF (NOT owner_write AND (shared_changed OR consent_changed))
    OR (owner_write AND shared_changed AND NOT consent_changed) THEN
   NEW.forum_consent_at := NULL;
   NEW.forum_display_name := NULL;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION app.guard_forum_profile_consent() FROM PUBLIC;
CREATE TRIGGER guard_forum_profile_consent BEFORE INSERT OR UPDATE ON public.volunteer_profiles
 FOR EACH ROW EXECUTE FUNCTION app.guard_forum_profile_consent();
COMMIT;
