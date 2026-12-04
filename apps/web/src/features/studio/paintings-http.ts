import type { AuthedArtist } from '@tiny/core'
import type { PaintingsService, StudioPaintingDetail } from './paintings-service.ts'

/**
 * The two read endpoints the game Studio needs for the painting library. They use the same
 * artist + hall-owner gate as the SA-01 routes (`currentArtist` then `mayUseStudio`); they are
 * reads, so there is no mutation guard. The PUT/DELETE piece routes stay where SA-01 put them.
 */

export interface PaintingsHttpDeps {
  service: PaintingsService
  currentArtist: () => Promise<AuthedArtist | null>
  mayUseStudio: (artist: AuthedArtist | null) => boolean
}

export interface PaintingsRouteContext {
  params: Promise<Record<string, string>>
}

export type PaintingsRouteHandler = (
  request: Request,
  context?: PaintingsRouteContext,
) => Promise<Response>

const NO_STORE = 'private, no-store'

function json(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: { 'cache-control': NO_STORE } })
}

export function createPaintingsHttp(deps: PaintingsHttpDeps) {
  async function actor(): Promise<{ ok: true; artist: AuthedArtist } | { ok: false; response: Response }> {
    const artist = await deps.currentArtist()
    if (!artist) return { ok: false, response: json({ error: 'unauthorized' }, 401) }
    if (!deps.mayUseStudio(artist)) return { ok: false, response: json({ error: 'forbidden' }, 403) }
    return { ok: true, artist }
  }

  async function idFrom(context: PaintingsRouteContext | undefined): Promise<string> {
    if (!context) return ''
    const params = await context.params
    return params.id ?? ''
  }

  const list: PaintingsRouteHandler = async () => {
    const guard = await actor()
    if (!guard.ok) return guard.response
    const { paintings } = await deps.service.library(guard.artist)
    return json({ paintings })
  }

  const read: PaintingsRouteHandler = async (_request, context) => {
    const guard = await actor()
    if (!guard.ok) return guard.response
    const id = await idFrom(context)
    const detail: StudioPaintingDetail | null = await deps.service.detail(guard.artist, id)
    if (!detail) return json({ error: 'That painting no longer exists' }, 404)
    return json(detail)
  }

  return { list, read }
}

export type PaintingsHttp = ReturnType<typeof createPaintingsHttp>
