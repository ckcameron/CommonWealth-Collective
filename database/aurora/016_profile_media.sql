BEGIN;
CREATE TABLE public.profile_media (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid NOT NULL REFERENCES public.app_users(id),
 content_type text NOT NULL CHECK(content_type IN ('image/jpeg','image/png','image/webp','video/mp4','video/webm')),
 size_bytes integer NOT NULL CHECK(size_bytes BETWEEN 12 AND 104857600 AND (content_type NOT LIKE 'image/%' OR size_bytes <= 10485760)),
 storage_key text NOT NULL UNIQUE CHECK(storage_key ~ '^profile-media/(test|production)/ready/[0-9a-f-]{36}$'),
 version_id text CHECK(version_id IS NULL OR (length(version_id) BETWEEN 1 AND 1024 AND version_id<>'null')),
 created_at timestamptz NOT NULL DEFAULT now(),
 verified_at timestamptz,
 consent_at timestamptz,
 consent_version text,
 consent_revoked_at timestamptz,
 deleted_at timestamptz,
 CHECK((version_id IS NULL)=(verified_at IS NULL)),
 CHECK((consent_at IS NULL)=(consent_version IS NULL)),
 CHECK(consent_version IS NULL OR consent_version ~ '^profile-media-promotion-v[1-9][0-9]*$'),
 CHECK(consent_revoked_at IS NULL OR (consent_at IS NOT NULL AND consent_revoked_at>=consent_at)),
 CHECK(deleted_at IS NULL OR consent_at IS NULL OR consent_revoked_at IS NOT NULL)
);
ALTER TABLE public.profile_media ENABLE ROW LEVEL SECURITY;
CREATE POLICY profile_media_owner ON public.profile_media FOR ALL TO cw_api
 USING(user_id=app.current_user_id()) WITH CHECK(user_id=app.current_user_id());
REVOKE ALL ON public.profile_media FROM cw_api;
-- The API may create a reservation and later pin its verified version,
-- withdraw permission, or tombstone the row; it cannot rewrite the original
-- consent receipt, owner, object key or declared format.
GRANT SELECT ON public.profile_media TO cw_api;
GRANT INSERT(user_id,content_type,size_bytes,storage_key,consent_at,consent_version) ON public.profile_media TO cw_api;
GRANT UPDATE(version_id,verified_at,consent_revoked_at,deleted_at) ON public.profile_media TO cw_api;
COMMIT;
