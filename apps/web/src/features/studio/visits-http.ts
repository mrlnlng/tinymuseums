import type { AuthedArtist } from '@tiny/core'
import { reportDays } from './report-days.ts'
import type { VisitsService } from './visits-service.ts'

/**
 * The HTTP shell for the two report reads. It repeats http.ts's actor check exactly (401 without a
 * session, 403 for an artist who is not the hall owner); reads are GETs, so there is no mutation
 * body or same-origin guard. Kept separate so the reports need no edit to the shared Studio shell.
 */

export interface VisitsHttpDeps {
  service: VisitsService
  currentArtist: () => Promise<AuthedArtist | null>
  mayUseStudio: (artist: AuthedArtist | null) => boolean
}

export type VisitsRouteHandler = (request: Request) => Promise<Response>

const NO_STORE = 'private, no-store'

function json(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: { 'cache-control': NO_STORE } })
}

export function createVisitsHttp(deps: VisitsHttpDeps) {
  async function actor(): Promise<{ ok: true; artist: AuthedArtist } | { ok: false; response: Response }> {
    const artist = await deps.currentArtist()
    if (!artist) return { ok: false, response: json({ error: 'unauthorized' }, 401) }
    if (!deps.mayUseStudio(artist)) return { ok: false, response: json({ error: 'forbidden' }, 403) }
    return { ok: true, artist }
  }

  const visits: VisitsRouteHandler = async (request) => {
    const guard = await actor()
    if (!guard.ok) return guard.response
    const days = reportDays(new URL(request.url).searchParams.get('days'))
    return json(await deps.service.visits(days))
  }

  const analytics = async (): Promise<Response> => {
    const guard = await actor()
    if (!guard.ok) return guard.response
    return json(await deps.service.analytics(guard.artist.id))
  }

  return { visits, analytics }
}

export type VisitsHttp = ReturnType<typeof createVisitsHttp>
