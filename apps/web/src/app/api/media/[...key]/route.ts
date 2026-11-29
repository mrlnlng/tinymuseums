import { env, getStorage, mediaAudience, type MediaAudience } from '@tiny/core'
import { currentMember } from '@/shared/lib/member-session'
import { currentArtist } from '@/shared/lib/session'

const CONTENT_TYPES: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  avif: 'image/avif',
  tif: 'image/tiff',
}

const CACHE_CONTROL = 'public, max-age=31536000, immutable'
const PRIVATE = 'private, no-store'

async function isOwner(audience: Exclude<MediaAudience, 'public'>): Promise<boolean> {
  if ('member' in audience) return (await currentMember())?.member.id === audience.member
  return (await currentArtist())?.id === audience.artist
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ key: string[] }> },
) {
  const { key } = await params
  const storageKey = key.join('/')

  if (storageKey.includes('..')) {
    return new Response('Not found', { status: 404 })
  }

  const audience = await mediaAudience(storageKey)
  const isPublic = audience === 'public'
  // Someone else's private file answers as if it did not exist.
  if (!isPublic && !(await isOwner(audience))) {
    return new Response('Not found', { status: 404, headers: { 'cache-control': PRIVATE } })
  }

  const origin = env.mediaOriginUrl
  if (origin && isPublic) {
    return new Response(null, {
      status: 308,
      headers: {
        location: `${origin.replace(/\/$/, '')}/${storageKey}`,
        'cache-control': CACHE_CONTROL,
      },
    })
  }

  try {
    const { body, size } = await getStorage().getStream(storageKey)
    const extension = storageKey.split('.').pop()?.toLowerCase() ?? ''
    const headers: Record<string, string> = {
      'content-type': CONTENT_TYPES[extension] ?? 'application/octet-stream',
      'cache-control': isPublic ? CACHE_CONTROL : PRIVATE,
    }
    if (size !== null) headers['content-length'] = String(size)

    return new Response(body, { headers })
  } catch {
    return new Response('Not found', { status: 404, headers: isPublic ? {} : { 'cache-control': PRIVATE } })
  }
}
