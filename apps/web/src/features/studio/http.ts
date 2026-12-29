import type { AuthedArtist } from '@tiny/core'
import { readJsonBody } from '../../shared/lib/read-json-body.ts'
import type { StudioFailure, StudioService } from './service.ts'

/**
 * The HTTP shell for the Studio routes: session gate, CSRF guard, JSON in/out and the
 * mapping from a service result to a status code. The route files are one-line exports of
 * these handlers; the tests build the same shell with a fake service and a fake session.
 */

export interface StudioHttpDeps {
  service: StudioService
  currentArtist: () => Promise<AuthedArtist | null>
  mayUseStudio: (artist: AuthedArtist | null) => boolean
  isSameOriginMutation: (request: Request, requireJson: boolean) => boolean
  clientIp: (headers: Headers) => string | null
  setSessionCookie: (token: string, expiresAt: Date) => Promise<void>
  clearSessionCookie: () => Promise<void>
  sessionToken: () => Promise<string | undefined>
}

export interface StudioRouteContext {
  params: Promise<Record<string, string>>
}

export type StudioRouteHandler = (request: Request, context?: StudioRouteContext) => Promise<Response>

const NO_STORE = 'private, no-store'
const MAX_BODY_BYTES = 512 * 1024

function json(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: { 'cache-control': NO_STORE } })
}

function failed(result: StudioFailure): Response {
  return json(result.checks ? { error: result.error, checks: result.checks } : { error: result.error }, result.status)
}

type Body = { ok: true; body: Record<string, unknown> } | { ok: false; response: Response }

async function body(request: Request): Promise<Body> {
  const parsed = await readJsonBody(request, MAX_BODY_BYTES)
  if (!parsed.ok) {
    return { ok: false, response: parsed.error === 'too_large' ? json({ error: 'Request body is too large' }, 413) : json({ error: 'Invalid JSON' }, 400) }
  }
  if (parsed.body === null || typeof parsed.body !== 'object' || Array.isArray(parsed.body)) {
    return { ok: false, response: json({ error: 'Send a JSON object' }, 400) }
  }
  return { ok: true, body: parsed.body as Record<string, unknown> }
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

export function createStudioHttp(deps: StudioHttpDeps) {
  async function actor(): Promise<{ ok: true; artist: AuthedArtist } | { ok: false; response: Response }> {
    const artist = await deps.currentArtist()
    if (!artist) return { ok: false, response: json({ error: 'unauthorized' }, 401) }
    if (!deps.mayUseStudio(artist)) return { ok: false, response: json({ error: 'forbidden' }, 403) }
    return { ok: true, artist }
  }

  function denied(request: Request, requireJson: boolean): Response | null {
    return deps.isSameOriginMutation(request, requireJson) ? null : json({ error: 'forbidden' }, 403)
  }

  // A dynamic route's context is a promise of params; static routes do not pass one.
  async function paramValue(context: StudioRouteContext | undefined, name: string): Promise<string> {
    if (!context) return ''
    const params = await context.params
    return params[name] ?? ''
  }

  const session: StudioRouteHandler = async () => {
    const guard = await actor()
    if (!guard.ok) return guard.response
    return json({ artist: deps.service.session(guard.artist) })
  }

  const overview: StudioRouteHandler = async () => {
    const guard = await actor()
    if (!guard.ok) return guard.response
    return json(await deps.service.overview(guard.artist))
  }

  const signIn: StudioRouteHandler = async (request) => {
    const blocked = denied(request, true)
    if (blocked) return blocked
    const parsed = await body(request)
    if (!parsed.ok) return parsed.response

    const result = await deps.service.signIn({
      email: text(parsed.body.email),
      password: text(parsed.body.password),
      ip: deps.clientIp(request.headers),
    })
    if (!result.ok) return failed(result)

    await deps.setSessionCookie(result.token, result.expiresAt)
    return json({ artist: deps.service.session(result.artist) })
  }

  const signOut: StudioRouteHandler = async (request) => {
    // Matches signOutAction: clearing a stale cookie must not itself need a live session.
    const blocked = denied(request, false)
    if (blocked) return blocked

    const token = await deps.sessionToken()
    if (token) await deps.service.signOut(token)
    await deps.clearSessionCookie()
    return json({ ok: true })
  }

  const updatePiece: StudioRouteHandler = async (request, context) => {
    const guard = await actor()
    if (!guard.ok) return guard.response
    const blocked = denied(request, true)
    if (blocked) return blocked
    const parsed = await body(request)
    if (!parsed.ok) return parsed.response

    const result = await deps.service.updatePiece(guard.artist, {
      id: await paramValue(context, 'id'),
      title: text(parsed.body.title),
      description: text(parsed.body.description),
      shopUrl: typeof parsed.body.shopUrl === 'string' ? parsed.body.shopUrl : null,
      wallpaperUrl: typeof parsed.body.wallpaperUrl === 'string' ? parsed.body.wallpaperUrl : null,
    })
    return result.ok ? json({ ok: true }) : failed(result)
  }

  const deletePiece: StudioRouteHandler = async (request, context) => {
    const guard = await actor()
    if (!guard.ok) return guard.response
    const blocked = denied(request, false)
    if (blocked) return blocked
    return json(await deps.service.deletePiece(guard.artist, await paramValue(context, 'id')))
  }

  const publish: StudioRouteHandler = async (request) => {
    const guard = await actor()
    if (!guard.ok) return guard.response
    const blocked = denied(request, false)
    if (blocked) return blocked
    const result = await deps.service.publish(guard.artist)
    return result.ok ? json(result) : failed(result)
  }

  const unpublish: StudioRouteHandler = async (request) => {
    const guard = await actor()
    if (!guard.ok) return guard.response
    const blocked = denied(request, false)
    if (blocked) return blocked
    return json(await deps.service.unpublish(guard.artist))
  }

  const publishAll: StudioRouteHandler = async (request) => {
    const guard = await actor()
    if (!guard.ok) return guard.response
    const blocked = denied(request, false)
    if (blocked) return blocked
    const result = await deps.service.publishAll()
    return result.ok ? json(result) : failed(result)
  }

  const createCode: StudioRouteHandler = async (request) => {
    const guard = await actor()
    if (!guard.ok) return guard.response
    const blocked = denied(request, true)
    if (blocked) return blocked
    const parsed = await body(request)
    if (!parsed.ok) return parsed.response
    const result = await deps.service.createCode(guard.artist, text(parsed.body.placement))
    return result.ok ? json(result, 201) : failed(result)
  }

  const deleteCode: StudioRouteHandler = async (request, context) => {
    const guard = await actor()
    if (!guard.ok) return guard.response
    const blocked = denied(request, false)
    if (blocked) return blocked
    return json(await deps.service.deleteCode(guard.artist, await paramValue(context, 'token')))
  }

  const listGuestNotes: StudioRouteHandler = async (request) => {
    const guard = await actor()
    if (!guard.ok) return guard.response
    return json(await deps.service.listGuestNotes({ cursor: new URL(request.url).searchParams.get('cursor') }))
  }

  const deleteGuestNote: StudioRouteHandler = async (request, context) => {
    const guard = await actor()
    if (!guard.ok) return guard.response
    const blocked = denied(request, false)
    if (blocked) return blocked
    return json(await deps.service.hideGuestNote(await paramValue(context, 'id')))
  }

  const setBugResolved: StudioRouteHandler = async (request, context) => {
    const guard = await actor()
    if (!guard.ok) return guard.response
    const blocked = denied(request, true)
    if (blocked) return blocked
    const parsed = await body(request)
    if (!parsed.ok) return parsed.response
    if (typeof parsed.body.resolved !== 'boolean') return json({ error: 'Send resolved: true or false' }, 400)
    return json(await deps.service.setBugReportResolved(await paramValue(context, 'id'), parsed.body.resolved))
  }

  const place: StudioRouteHandler = async (request) => {
    const guard = await actor()
    if (!guard.ok) return guard.response
    const blocked = denied(request, true)
    if (blocked) return blocked
    const parsed = await body(request)
    if (!parsed.ok) return parsed.response
    const result = await deps.service.placePainting(text(parsed.body.id), text(parsed.body.target))
    return result.ok ? json(result) : failed(result)
  }

  const nudge: StudioRouteHandler = async (request) => {
    const guard = await actor()
    if (!guard.ok) return guard.response
    const blocked = denied(request, true)
    if (blocked) return blocked
    const parsed = await body(request)
    if (!parsed.ok) return parsed.response
    const result = await deps.service.nudgeInRow(
      text(parsed.body.location),
      text(parsed.body.id),
      parsed.body.by === 'up' ? 'up' : 'down',
    )
    return result.ok ? json(result) : failed(result)
  }

  const publishLocation: StudioRouteHandler = async (request) => {
    const guard = await actor()
    if (!guard.ok) return guard.response
    const blocked = denied(request, true)
    if (blocked) return blocked
    const parsed = await body(request)
    if (!parsed.ok) return parsed.response
    const result = await deps.service.publishLocation(text(parsed.body.location))
    return result.ok ? json(result) : failed(result)
  }

  const discardLocation: StudioRouteHandler = async (request) => {
    const guard = await actor()
    if (!guard.ok) return guard.response
    const blocked = denied(request, true)
    if (blocked) return blocked
    const parsed = await body(request)
    if (!parsed.ok) return parsed.response
    const result = await deps.service.discardLocation(text(parsed.body.location))
    return result.ok ? json(result) : failed(result)
  }

  const saveDoors: StudioRouteHandler = async (request) => {
    const guard = await actor()
    if (!guard.ok) return guard.response
    const blocked = denied(request, true)
    if (blocked) return blocked
    const parsed = await body(request)
    if (!parsed.ok) return parsed.response
    const result = await deps.service.saveDoors(parsed.body.doors, parsed.body)
    return result.ok ? json(result) : failed(result)
  }

  const publishDoors: StudioRouteHandler = async (request) => {
    const guard = await actor()
    if (!guard.ok) return guard.response
    const blocked = denied(request, false)
    if (blocked) return blocked
    return json(await deps.service.publishDoors())
  }

  const discardDoors: StudioRouteHandler = async (request) => {
    const guard = await actor()
    if (!guard.ok) return guard.response
    const blocked = denied(request, false)
    if (blocked) return blocked
    return json(await deps.service.discardDoors())
  }

  return {
    session,
    overview,
    signIn,
    signOut,
    updatePiece,
    deletePiece,
    publish,
    unpublish,
    publishAll,
    createCode,
    deleteCode,
    listGuestNotes,
    deleteGuestNote,
    setBugResolved,
    place,
    nudge,
    publishLocation,
    discardLocation,
    saveDoors,
    publishDoors,
    discardDoors,
  }
}

export type StudioHttp = ReturnType<typeof createStudioHttp>
