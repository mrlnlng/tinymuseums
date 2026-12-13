import { getStorage, listArtReports, moderateArt } from '@tiny/core'
import { checkMutation, json, readMemberBody } from '@/shared/lib/member-route'
import { currentArtist, mayUseStudio } from '@/shared/lib/session'

const idPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i

async function requireOwner() {
  const artist = await currentArtist()
  if (!artist) return json({ error: 'unauthorized' }, 401)
  if (!mayUseStudio(artist)) return json({ error: 'forbidden' }, 403)
  return null
}

export async function GET(request: Request) {
  const denied = await requireOwner()
  if (denied) return denied
  const reports = await listArtReports()
  const thumb = new URL(request.url).searchParams.get('thumbnail')
  if (thumb !== null) {
    const key = reports.find((report) => report.id === thumb)?.thumbKey
    if (!key) return json({ error: 'not_found' }, 404)
    const bytes = await getStorage().get(key)
    return new Response(new Uint8Array(bytes), {
      headers: { 'content-type': 'image/png', 'cache-control': 'private, no-store' },
    })
  }
  return json({
    reports: reports.map(({ thumbKey, ...report }) => ({
      ...report, thumbnail: thumbKey ? `/api/studio/art-reports?thumbnail=${report.id}` : null,
    })),
  })
}

export async function POST(request: Request) {
  const denied = checkMutation(request, true) ?? await requireOwner()
  if (denied) return denied
  const body = await readMemberBody(request, 512)
  if (!body.ok) return body.response
  const { id, action } = (body.body ?? {}) as Record<string, unknown>
  if (typeof id !== 'string' || !idPattern.test(id) || (action !== 'hide' && action !== 'restore')) {
    return json({ error: 'invalid' }, 400)
  }
  if (!await moderateArt(id, action)) return json({ error: 'not_found' }, 404)
  return json({ ok: true })
}
