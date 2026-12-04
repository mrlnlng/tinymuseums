import type { AuthedArtist } from '@tiny/core'
import { readJsonBody } from '../../shared/lib/read-json-body.ts'
import type { UploadFailure, UploadService } from './upload-service.ts'

/**
 * The HTTP shell for the two upload calls (SA-07). It repeats the SA-01 shell's rules exactly:
 * 401 without an artist session, 403 for an artist who is not the hall owner, and the same-origin
 * JSON guard on both mutations. The response shapes stay the web editor's:
 * presign returns `{ url, key, headers, expiresAt }` and register returns `{ ok, pieceId }`.
 */

export interface UploadHttpDeps {
  service: UploadService
  currentArtist: () => Promise<AuthedArtist | null>
  mayUseStudio: (artist: AuthedArtist | null) => boolean
  isSameOriginMutation: (request: Request, requireJson: boolean) => boolean
}

export type UploadRouteHandler = (request: Request) => Promise<Response>

const NO_STORE = 'private, no-store'
const MAX_BODY_BYTES = 64 * 1024

function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return Response.json(body, { status, headers: { 'cache-control': NO_STORE, ...headers } })
}

function failed(result: UploadFailure): Response {
  const headers: Record<string, string> = {}
  if (result.retryAfterSeconds !== undefined) headers['retry-after'] = String(result.retryAfterSeconds)
  return json({ error: result.error }, result.status, headers)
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

function text(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

export function createUploadHttp(deps: UploadHttpDeps) {
  async function actor(): Promise<{ ok: true; artist: AuthedArtist } | { ok: false; response: Response }> {
    const artist = await deps.currentArtist()
    if (!artist) return { ok: false, response: json({ error: 'unauthorized' }, 401) }
    if (!deps.mayUseStudio(artist)) return { ok: false, response: json({ error: 'forbidden' }, 403) }
    return { ok: true, artist }
  }

  function denied(request: Request): Response | null {
    return deps.isSameOriginMutation(request, true) ? null : json({ error: 'forbidden' }, 403)
  }

  const presign: UploadRouteHandler = async (request) => {
    const guard = await actor()
    if (!guard.ok) return guard.response
    const blocked = denied(request)
    if (blocked) return blocked
    const parsed = await body(request)
    if (!parsed.ok) return parsed.response

    const result = await deps.service.presign(guard.artist, {
      contentType: text(parsed.body.contentType),
      digest: text(parsed.body.digest),
      bytes: Number(parsed.body.bytes ?? 0),
    })
    if (!result.ok) return failed(result)
    const { ok: _ok, ...presigned } = result
    return json(presigned)
  }

  const createPiece: UploadRouteHandler = async (request) => {
    const guard = await actor()
    if (!guard.ok) return guard.response
    const blocked = denied(request)
    if (blocked) return blocked
    const parsed = await body(request)
    if (!parsed.ok) return parsed.response

    const result = await deps.service.createPiece(guard.artist, {
      contentType: text(parsed.body.contentType),
      digest: text(parsed.body.digest),
      title: text(parsed.body.title),
      description: text(parsed.body.description),
      shopUrl: typeof parsed.body.shopUrl === 'string' ? parsed.body.shopUrl : null,
      wallpaperUrl: typeof parsed.body.wallpaperUrl === 'string' ? parsed.body.wallpaperUrl : null,
    })
    if (!result.ok) return failed(result)
    return json({ ok: true, pieceId: result.pieceId })
  }

  return { presign, createPiece }
}

export type UploadHttp = ReturnType<typeof createUploadHttp>
