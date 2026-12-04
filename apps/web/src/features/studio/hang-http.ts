import type { AuthedArtist } from '@tiny/core'
import type { HangService } from './hang-service.ts'

/**
 * The Hang board read endpoint. It uses the same artist + hall-owner gate as the SA-01
 * routes (`currentArtist` then `mayUseStudio`). It is a read, so there is no mutation guard.
 *
 * The board's writes are the SA-01 location routes (`place`, `nudge`, `publish`, `discard`):
 * they already run the core functions behind the same gate, so the game sends one request per
 * action instead of a sequence of raw draft writes.
 */

export interface HangHttpDeps {
  service: HangService
  currentArtist: () => Promise<AuthedArtist | null>
  mayUseStudio: (artist: AuthedArtist | null) => boolean
}

export type HangRouteHandler = (request: Request) => Promise<Response>

const NO_STORE = 'private, no-store'

function json(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: { 'cache-control': NO_STORE } })
}

export function createHangHttp(deps: HangHttpDeps) {
  const board: HangRouteHandler = async (request) => {
    const artist = await deps.currentArtist()
    if (!artist) return json({ error: 'unauthorized' }, 401)
    if (!deps.mayUseStudio(artist)) return json({ error: 'forbidden' }, 403)

    const room = new URL(request.url).searchParams.get('room')
    const result = await deps.service.board(artist, room)
    if (!result) return json({ error: 'That room no longer exists' }, 404)
    return json(result)
  }

  return { board }
}

export type HangHttp = ReturnType<typeof createHangHttp>
