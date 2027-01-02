import type { AuthedArtist } from '@tiny/core'
import type { PerformanceService } from './performance-service.ts'
import { reportDays } from './report-days.ts'

/**
 * The HTTP shell for the performance report. It repeats http.ts's actor check exactly (401
 * without a session, 403 for an artist who is not the hall owner); the report is a read, so
 * there is no mutation body or same-origin guard.
 */

export interface PerformanceHttpDeps {
  service: PerformanceService
  currentArtist: () => Promise<AuthedArtist | null>
  mayUseStudio: (artist: AuthedArtist | null) => boolean
}

export type PerformanceRouteHandler = (request: Request) => Promise<Response>

const NO_STORE = 'private, no-store'

function json(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: { 'cache-control': NO_STORE } })
}

export function createPerformanceHttp(deps: PerformanceHttpDeps) {
  const summary: PerformanceRouteHandler = async (request) => {
    const artist = await deps.currentArtist()
    if (!artist) return json({ error: 'unauthorized' }, 401)
    if (!deps.mayUseStudio(artist)) return json({ error: 'forbidden' }, 403)
    const days = reportDays(new URL(request.url).searchParams.get('days'))
    return json(await deps.service.summary(days))
  }

  return { summary }
}

export type PerformanceHttp = ReturnType<typeof createPerformanceHttp>
