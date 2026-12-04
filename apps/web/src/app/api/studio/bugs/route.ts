import { bugsService } from '@/features/studio/bugs-service'
import { currentArtist, mayUseStudio } from '@/shared/lib/session'

export const dynamic = 'force-dynamic'

const NO_STORE = { 'cache-control': 'private, no-store' }

/**
 * Bug-report moderation list. `?resolved=true` is the fixed tab; anything else is the open tab.
 * The response is `{ resolved, reports, open }`; `open` keeps the open tab's badge right on either
 * tab. Same owner check as every other /api/studio route; a GET has no mutation guard to pass.
 */
export async function GET(request: Request) {
  const artist = await currentArtist()
  if (!artist) return Response.json({ error: 'unauthorized' }, { status: 401, headers: NO_STORE })
  if (!mayUseStudio(artist)) return Response.json({ error: 'forbidden' }, { status: 403, headers: NO_STORE })

  const resolved = new URL(request.url).searchParams.get('resolved') === 'true'
  return Response.json(await bugsService.list(resolved), { headers: NO_STORE })
}
