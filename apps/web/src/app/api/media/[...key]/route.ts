import { env, getStorage, mediaAudience, type MediaAudience } from '@tiny/core'
import { currentMember } from '@/shared/lib/member-session'
import { currentArtist } from '@/shared/lib/session'
import { mediaRedirect } from './media-redirect'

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
const REDIRECT_CACHE_CONTROL = 'public, max-age=3600'

async function isOwner(audience: Exclude<MediaAudience, 'public'>): Promise<boolean> {
  if ('member' in audience) return (await currentMember())?.member.id === audience.member
  return (await currentArtist())?.id === audience.artist
}

export async function GET(
  request: Request,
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

  // `?direct=1` is the game's same-origin fallback when the media host itself is unreachable: it must get the
  // image bytes here, not a redirect back to that host. Ownership and visibility were checked above either way.
  const direct = new URL(request.url).searchParams.get('direct') === '1'
  const location = isPublic && !direct ? mediaRedirect(env.mediaOriginUrl, storageKey) : null
  if (location) {
    return new Response(null, {
      status: 308,
      // Not immutable: a wrong MEDIA_ORIGIN_URL must not stay in browsers for a year after it is fixed.
      headers: { location, 'cache-control': REDIRECT_CACHE_CONTROL },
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
