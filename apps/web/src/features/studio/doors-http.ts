import type { AuthedArtist } from '@tiny/core'
import { readJsonBody } from '../../shared/lib/read-json-body.ts'
import type { DoorsService } from './doors-service.ts'
import type { StudioFailure } from './service.ts'

/**
 * The HTTP shell for the Doors editor. It repeats the SA-01 route rules exactly:
 * `currentArtist` then `mayUseStudio` (401 / 403), and every mutation goes through the same
 * same-origin check (`isSameOriginMutation`), with a JSON object body where there is one.
 * Kept separate so the doors screen needs no edit to the shared Studio shell.
 */

export interface DoorsHttpDeps {
  service: DoorsService
  currentArtist: () => Promise<AuthedArtist | null>
  mayUseStudio: (artist: AuthedArtist | null) => boolean
  isSameOriginMutation: (request: Request, requireJson: boolean) => boolean
}

export type DoorsRouteHandler = (request: Request) => Promise<Response>

const NO_STORE = 'private, no-store'
const MAX_BODY_BYTES = 512 * 1024

function json(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: { 'cache-control': NO_STORE } })
}

function failed(result: StudioFailure): Response {
  return json({ error: result.error }, result.status)
}

type Body = { ok: true; body: Record<string, unknown> } | { ok: false; response: Response }

async function body(request: Request): Promise<Body> {
  const parsed = await readJsonBody(request, MAX_BODY_BYTES)
  if (!parsed.ok) {
    return {
      ok: false,
      response:
        parsed.error === 'too_large'
          ? json({ error: 'Request body is too large' }, 413)
          : json({ error: 'Invalid JSON' }, 400),
    }
  }
  if (parsed.body === null || typeof parsed.body !== 'object' || Array.isArray(parsed.body)) {
    return { ok: false, response: json({ error: 'Send a JSON object' }, 400) }
  }
  return { ok: true, body: parsed.body as Record<string, unknown> }
}

export function createDoorsHttp(deps: DoorsHttpDeps) {
  async function actor(): Promise<{ ok: true; artist: AuthedArtist } | { ok: false; response: Response }> {
    const artist = await deps.currentArtist()
    if (!artist) return { ok: false, response: json({ error: 'unauthorized' }, 401) }
    if (!deps.mayUseStudio(artist)) return { ok: false, response: json({ error: 'forbidden' }, 403) }
    return { ok: true, artist }
  }

  function denied(request: Request, requireJson: boolean): Response | null {
    return deps.isSameOriginMutation(request, requireJson) ? null : json({ error: 'forbidden' }, 403)
  }

  const read: DoorsRouteHandler = async () => {
    const guard = await actor()
    if (!guard.ok) return guard.response
    return json(await deps.service.state())
  }

  const save: DoorsRouteHandler = async (request) => {
    const guard = await actor()
    if (!guard.ok) return guard.response
    const blocked = denied(request, true)
    if (blocked) return blocked
    const parsed = await body(request)
    if (!parsed.ok) return parsed.response
    const result = await deps.service.save(parsed.body.doors, parsed.body)
    return result.ok ? json(result) : failed(result)
  }

  const publish: DoorsRouteHandler = async (request) => {
    const guard = await actor()
    if (!guard.ok) return guard.response
    const blocked = denied(request, false)
    if (blocked) return blocked
    return json(await deps.service.publish())
  }

  const discard: DoorsRouteHandler = async (request) => {
    const guard = await actor()
    if (!guard.ok) return guard.response
    const blocked = denied(request, false)
    if (blocked) return blocked
    return json(await deps.service.discard())
  }

  return { read, save, publish, discard }
}

export type DoorsHttp = ReturnType<typeof createDoorsHttp>
