import { codesView } from '@/features/studio/codes-service'
import { currentArtist, mayUseStudio } from '@/shared/lib/session'
import { studioHttp } from '../_lib/studio'

export const dynamic = 'force-dynamic'

const NO_STORE = { 'cache-control': 'private, no-store' }

/**
 * The game's codes table. The web page reads the same `codesView`, so a placement, its scans and
 * its link are computed once. Auth is the SA-01 artist gate (`tm_session` + hall owner); a read
 * needs no same-origin mutation guard.
 */
export async function GET() {
  const artist = await currentArtist()
  if (!artist) return Response.json({ error: 'unauthorized' }, { status: 401, headers: NO_STORE })
  if (!mayUseStudio(artist)) return Response.json({ error: 'forbidden' }, { status: 403, headers: NO_STORE })
  return Response.json(await codesView(artist.id), { headers: NO_STORE })
}

export async function POST(request: Request) {
  return studioHttp.createCode(request)
}
