import {
  S3Client,
  HeadObjectCommand,
  GetObjectCommand,
  CopyObjectCommand,
  DeleteObjectCommand,
} from '@aws-sdk/client-s3'
import { createPresignedPost } from '@aws-sdk/s3-presigned-post'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'
import { randomUUID } from 'node:crypto'
import type { FastifyInstance } from 'fastify'
import type { registerCommunity } from './community.js'

const types = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'video/mp4',
  'video/webm',
]
export const consentVersion = 'profile-media-promotion-v1'
const MB = 1024 * 1024
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export type MediaTarget = {
  id: string
  storage_key: string
  content_type: string
  size_bytes: number
  version_id: string | null
}
export interface ProfileMediaStorage {
  upload(
    t: MediaTarget,
  ): Promise<{ url: string; fields: Record<string, string> }>
  verify(t: MediaTarget): Promise<string>
  download(t: MediaTarget): Promise<{ url: string; expiresIn: number }>
  delete(t: MediaTarget): Promise<void>
}
// Browser metadata is an untrusted declaration. Reject unsupported formats,
// oversized allocations and missing explicit consent choices before an S3 grant
// is issued; synthetic content affirmation is mandatory in the test environment.
export function mediaInput(input: unknown, isTest: boolean) {
  if (!input || typeof input !== 'object') return null
  const b = input as Record<string, unknown>
  if (
    typeof b.content_type !== 'string' ||
    !types.includes(b.content_type) ||
    typeof b.size_bytes !== 'number' ||
    !Number.isSafeInteger(b.size_bytes) ||
    b.size_bytes < 12 ||
    b.size_bytes > (b.content_type.startsWith('image/') ? 10 : 100) * MB ||
    typeof b.consent !== 'boolean' ||
    (b.consent && b.consent_version !== consentVersion) ||
    (isTest && b.synthetic !== true)
  )
    return null
  return {
    content_type: b.content_type,
    size_bytes: b.size_bytes,
    consent: b.consent,
  }
}
// Verify the leading container signature on the actual immutable uploaded
// version, not just S3 Content-Type. This is format validation, not malware scanning.
export function matchesMagic(type: string, bytes: Uint8Array) {
  const b = Buffer.from(bytes)
  switch (type) {
    case 'image/jpeg':
      return b.subarray(0, 3).equals(Buffer.from([255, 216, 255]))
    case 'image/png':
      return b
        .subarray(0, 8)
        .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
    case 'image/webp':
      return (
        b.toString('ascii', 0, 4) === 'RIFF' &&
        b.toString('ascii', 8, 12) === 'WEBP'
      )
    case 'video/mp4':
      return b.toString('ascii', 4, 8) === 'ftyp'
    case 'video/webm':
      return (
        b.subarray(0, 4).equals(Buffer.from([26, 69, 223, 163])) &&
        b.includes(Buffer.from('webm'))
      )
    default:
      return false
  }
}
export function createProfileMediaStorage(
  env: NodeJS.ProcessEnv,
  clientOverride?: S3Client,
): ProfileMediaStorage | null {
  const bucket = env.PROFILE_MEDIA_BUCKET,
    region = env.PROFILE_MEDIA_REGION,
    kms = env.PROFILE_MEDIA_KMS_KEY_ARN,
    mode = env.DEPLOYMENT_ENVIRONMENT
  if (
    !bucket ||
    !region ||
    !kms ||
    mode !== 'test' ||
    !/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(bucket) ||
    !/^[a-z]{2}(?:-gov)?-[a-z]+-\d$/.test(region) ||
    !new RegExp(
      '^arn:aws:kms:' + region + ':\\d{12}:key/[0-9a-f-]{36}$',
      'i',
    ).test(kms)
  )
    return null
  const client = clientOverride ?? new S3Client({ region, maxAttempts: 2 })
  const stage = (t: MediaTarget) => {
    if (
      !new RegExp('^profile-media/' + mode + '/ready/[0-9a-f-]{36}$').test(
        t.storage_key,
      ) ||
      !mediaInput({ ...t, consent: false, synthetic: true }, mode === 'test')
    )
      throw Error('invalid media')
    return t.storage_key.replace('/ready/', '/staging/')
  }
  return {
    // Only the generated staging key can be uploaded. The ready key is never
    // directly writable by the browser; copying a version pins verified bytes.
    async upload(t) {
      return createPresignedPost(client, {
        Bucket: bucket,
        Key: stage(t),
        Expires: 300,
        Fields: {
          'Content-Type': t.content_type,
          'x-amz-server-side-encryption': 'aws:kms',
          'x-amz-server-side-encryption-aws-kms-key-id': kms,
        },
        Conditions: [
          ['content-length-range', t.size_bytes, t.size_bytes],
          { 'Content-Type': t.content_type },
          { 'x-amz-server-side-encryption': 'aws:kms' },
          { 'x-amz-server-side-encryption-aws-kms-key-id': kms },
        ],
      })
    },
    async verify(t) {
      const key = stage(t),
        head = await client.send(
          new HeadObjectCommand({ Bucket: bucket, Key: key }),
        )
      if (
        head.ContentLength !== t.size_bytes ||
        head.ContentType !== t.content_type ||
        head.ServerSideEncryption !== 'aws:kms' ||
        head.SSEKMSKeyId !== kms ||
        !head.VersionId ||
        head.VersionId === 'null'
      )
        throw Error('invalid upload')
      const obj = await client.send(
        new GetObjectCommand({
          Bucket: bucket,
          Key: key,
          VersionId: head.VersionId,
          Range: 'bytes=0-4095',
        }),
      )
      if (
        !obj.Body ||
        !matchesMagic(t.content_type, await obj.Body.transformToByteArray())
      )
        throw Error('invalid media format')
      const result = await client.send(
        new CopyObjectCommand({
          Bucket: bucket,
          Key: t.storage_key,
          CopySource:
            bucket +
            '/' +
            key +
            '?versionId=' +
            encodeURIComponent(head.VersionId),
          ServerSideEncryption: 'aws:kms',
          SSEKMSKeyId: kms,
          MetadataDirective: 'REPLACE',
          ContentType: t.content_type,
          CacheControl: 'private, no-store',
        }),
      )
      if (!result.VersionId || result.VersionId === 'null')
        throw Error('version required')
      return result.VersionId
    },
    // Preview grants are owner-authorized, version-pinned, short-lived and
    // never returned by public profile or forum endpoints.
    async download(t) {
      stage(t)
      if (!t.version_id) throw Error('unverified media')
      return {
        url: await getSignedUrl(
          client,
          new GetObjectCommand({
            Bucket: bucket,
            Key: t.storage_key,
            VersionId: t.version_id,
            ResponseContentType: t.content_type,
            ResponseCacheControl: 'private, no-store',
          }),
          { expiresIn: 60 },
        ),
        expiresIn: 60,
      }
    },
    async delete(t) {
      stage(t)
      if (t.version_id)
        await client.send(
          new DeleteObjectCommand({
            Bucket: bucket,
            Key: t.storage_key,
            VersionId: t.version_id,
          }),
        )
    },
  }
}

export function registerProfileMedia(
  app: FastifyInstance,
  context: ReturnType<typeof registerCommunity>,
  env: NodeJS.ProcessEnv,
  storage: ProfileMediaStorage | null,
) {
  // This service deliberately does not expose volunteer media to the admin
  // surface. A separate, consent-aware promotional review workflow is required
  // before any organization use; consent never implies automatic publication.
  if (env.API_SURFACE === 'private') return
  // Until a separate production storage, scanning and promotional review
  // workflow is approved, this feature is deliberately test-only.
  const enabled =
    Boolean(storage) &&
    env.DEPLOYMENT_ENVIRONMENT === 'test'
  const fields =
    'id,content_type,size_bytes,created_at,verified_at,consent_at,consent_version,consent_revoked_at'
  app.get('/api/profile/media', async (req) => {
    if (!enabled) return { enabled: false, media: [] }
    return context(
      req.user!.cognitoSub,
      req.user!.displayName,
      async (c, id) => ({
        enabled: true,
        media: (
          await c.query(
            'SELECT ' +
              fields +
              " FROM public.profile_media WHERE user_id=$1 AND deleted_at IS NULL AND (verified_at IS NOT NULL OR created_at>now()-interval '5 minutes') ORDER BY created_at DESC",
            [id],
          )
        ).rows,
      }),
    )
  })
  app.post('/api/profile/media', async (req, reply) => {
    if (!enabled || !storage)
      return reply.code(503).send({ error: 'Media storage unavailable.' })
    const b = mediaInput(req.body, env.DEPLOYMENT_ENVIRONMENT === 'test')
    if (!b)
      return reply
        .code(400)
        .send({
          error:
            'Choose an allowed format, size, and explicit consent choice. Test uploads must be synthetic.',
        })
    return context(
      req.user!.cognitoSub,
      req.user!.displayName,
      async (c, id) => {
        // Serialize reservation accounting per authenticated owner. This prevents
        // concurrent grant requests from independently passing the same quota.
        await c.query(
          'SELECT id FROM public.app_users WHERE id=$1 FOR UPDATE',
          [id],
        )
        const {
          rows: [quota],
        } = await c.query(
          "SELECT count(*)::integer AS count,COALESCE(sum(size_bytes),0)::integer AS bytes FROM public.profile_media WHERE user_id=$1 AND deleted_at IS NULL AND (verified_at IS NOT NULL OR created_at>now()-interval '5 minutes')",
          [id],
        )
        if (quota.count >= 20 || quota.bytes + b.size_bytes > 500 * MB)
          return reply
            .code(409)
            .send({ error: 'Media quota reached (20 files or 500 MiB).' })
        const key =
          'profile-media/' +
          env.DEPLOYMENT_ENVIRONMENT +
          '/ready/' +
          randomUUID()
        const {
          rows: [t],
        } = await c.query<MediaTarget>(
          'INSERT INTO public.profile_media(user_id,content_type,size_bytes,storage_key,consent_at,consent_version) VALUES($1,$2,$3,$4,CASE WHEN $5 THEN now() END,CASE WHEN $5 THEN $6 END) RETURNING id,storage_key,content_type,size_bytes,version_id',
          [id, b.content_type, b.size_bytes, key, b.consent, consentVersion],
        )
        if (!t) throw Error('Media reservation failed')
        return reply.code(201).send({ id: t.id, ...(await storage.upload(t)) })
      },
    )
  })
  for (const action of ['verify', 'download', 'revoke', 'delete'] as const)
    app.post<{ Params: { id: string } }>(
      '/api/profile/media/:id/' + action,
      async (req, reply) => {
        if (!enabled || !storage)
          return reply.code(503).send({ error: 'Media storage unavailable.' })
        if (!uuid.test(req.params.id)) return reply.code(404).send()
        return context(
          req.user!.cognitoSub,
          req.user!.displayName,
          async (c, id) => {
            // Never trust ownership or storage keys from a route parameter. Lock the
            // owner-scoped row before verification, withdrawal, preview or deletion.
            const {
              rows: [t],
            } = await c.query<MediaTarget>(
              'SELECT id,storage_key,content_type,size_bytes,version_id FROM public.profile_media WHERE user_id=$1 AND id=$2 AND deleted_at IS NULL FOR UPDATE',
              [id, req.params.id],
            )
            if (!t) return reply.code(404).send()
            if (action === 'revoke') {
              await c.query(
                'UPDATE public.profile_media SET consent_revoked_at=COALESCE(consent_revoked_at,now()) WHERE id=$1 AND consent_at IS NOT NULL',
                [t.id],
              )
              return { ok: true }
            }
            if (action === 'delete') {
              await storage.delete(t)
              await c.query(
                'UPDATE public.profile_media SET deleted_at=now(), consent_revoked_at=CASE WHEN consent_at IS NOT NULL THEN COALESCE(consent_revoked_at,now()) END WHERE id=$1',
                [t.id],
              )
              return { ok: true }
            }
            if (action === 'download') {
              if (!t.version_id)
                return reply.code(409).send({ error: 'Upload not verified.' })
              return storage.download(t)
            }
            if (t.version_id) return { ok: true }
            const eligible = await c.query(
              "SELECT 1 FROM public.profile_media WHERE id=$1 AND created_at>now()-interval '5 minutes'",
              [t.id],
            )
            if (!eligible.rowCount)
              return reply.code(409).send({ error: 'Upload expired.' })
            try {
              const version = await storage.verify(t)
              await c.query(
                'UPDATE public.profile_media SET version_id=$2,verified_at=now() WHERE id=$1',
                [t.id, version],
              )
              return { ok: true }
            } catch {
              return reply
                .code(400)
                .send({
                  error:
                    'Upload format, size or encryption could not be verified.',
                })
            }
          },
        )
      },
    )
}
