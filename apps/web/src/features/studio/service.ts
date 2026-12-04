import type { AuthedArtist, MuseumDoor } from '@tiny/core'

/**
 * The one place the Studio's business rules live. The Next server actions and the REST
 * routes both call this service, so their permission checks, validation and core calls
 * cannot drift apart.
 *
 * The service takes its database/core functions through `deps` so the unit tests can run
 * without a database; the real instance is wired in `studio-service-instance.ts`.
 */

type Core = typeof import('@tiny/core')

export interface StudioServiceDeps {
  core: Core
  /** Same validation the painting editor has always used. */
  isHttpUrl: (value: string) => boolean
  /** True when this email has spent its password-attempt budget. */
  checkPasswordRateLimit: (email: string) => Promise<boolean>
  hallOwnerEmail: string
}

export type StudioFailureStatus = 400 | 401 | 403 | 404 | 409 | 429

export interface PublishCheck {
  code: string
  label: string
  ok: boolean
  detail: string
}

export interface StudioFailure {
  ok: false
  status: StudioFailureStatus
  error: string
  /** Only for a failed publish: what still needs doing, for the checklist. */
  checks?: PublishCheck[]
}

export type StudioOk<T extends object = Record<never, never>> = { ok: true } & T

export interface StudioArtist {
  id: string
  name: string
  slug: string
  email: string
  status: string
}

export interface SignInInput {
  email: string
  password: string
  ip: string | null
}

export interface PieceUpdate {
  id: string
  title: string
  description: string
  shopUrl: string | null
  wallpaperUrl: string | null
}

export interface StudioService {
  session(artist: AuthedArtist): StudioArtist
  signIn(input: SignInInput): Promise<StudioOk<{ token: string; expiresAt: Date; artist: AuthedArtist }> | StudioFailure>
  signOut(token: string): Promise<void>
  updatePiece(artist: AuthedArtist, input: PieceUpdate): Promise<StudioOk | StudioFailure>
  deletePiece(artist: AuthedArtist, id: string): Promise<StudioOk>
  publish(artist: AuthedArtist): Promise<StudioOk<{ checks: PublishCheck[] }> | StudioFailure>
  unpublish(artist: AuthedArtist): Promise<StudioOk>
  createCode(artist: AuthedArtist, placement: string): Promise<StudioOk<{ token: string }> | StudioFailure>
  deleteCode(artist: AuthedArtist, token: string): Promise<StudioOk>
  hideGuestNote(id: string): Promise<StudioOk>
  setBugReportResolved(id: string, resolved: boolean): Promise<StudioOk>
  placePainting(pieceId: string, target: string): Promise<StudioOk<{ label?: string }> | StudioFailure>
  nudgeInRow(location: string, pieceId: string, by: 'up' | 'down'): Promise<StudioOk | StudioFailure>
  publishLocation(location: string): Promise<StudioOk<{ label: string }> | StudioFailure>
  discardLocation(location: string): Promise<StudioOk | StudioFailure>
  saveDoors(doors: MuseumDoor[] | unknown): Promise<StudioOk | StudioFailure>
  publishDoors(): Promise<StudioOk>
  discardDoors(): Promise<StudioOk>
  publishAll(): Promise<StudioOk | StudioFailure>
}

const PLACE_ERRORS: Record<string, string> = {
  unknown_painting: 'That painting is not ready to hang yet',
  zone_full: 'That frame already holds a painting',
  unknown_spot: 'That spot no longer exists',
  unknown_location: 'That location no longer exists',
}

function failure(status: StudioFailureStatus, error: string): StudioFailure {
  return { ok: false, status, error }
}

function placeFailure(reason: string): StudioFailure {
  return failure(reason === 'not_found' ? 404 : 400, PLACE_ERRORS[reason] ?? `Could not place it (${reason})`)
}

export function createStudioService(deps: StudioServiceDeps): StudioService {
  const { core } = deps

  /** The shape both the session endpoint and sign-in hand back. */
  function session(artist: AuthedArtist): StudioArtist {
    return {
      id: artist.id,
      name: artist.displayName,
      slug: artist.slug,
      email: artist.email,
      status: artist.status,
    }
  }

  async function signIn(input: SignInInput): Promise<StudioOk<{ token: string; expiresAt: Date; artist: AuthedArtist }> | StudioFailure> {
    const email = input.email.trim().toLowerCase()

    const byIp = await core.hitForVisitor('sign-in', input.ip, { limit: 10, windowSeconds: 15 * 60 })
    if (!byIp.allowed) return failure(429, 'Too many attempts. Try again in a few minutes.')
    if (await deps.checkPasswordRateLimit(email)) {
      return failure(429, 'Too many attempts. Try again in a few minutes.')
    }

    const artist = await core.queryOne<AuthedArtist & { password_hash: string }>(
      `select id, slug, display_name as "displayName", email, status, password_hash
         from artists where email = $1`,
      [email],
    )
    if (!artist || !(await core.verifyPassword(input.password, artist.password_hash))) {
      return failure(401, 'That email and password do not match')
    }

    const owner = deps.hallOwnerEmail.trim().toLowerCase()
    if (owner === '' || email !== owner) {
      return failure(403, 'The studio is for the museum owner only')
    }

    const created = await core.createSession(artist.id)
    const authed: AuthedArtist = {
      id: artist.id,
      slug: artist.slug,
      displayName: artist.displayName,
      email: artist.email,
      status: artist.status,
    }
    return { ok: true, token: created.token, expiresAt: created.expiresAt, artist: authed }
  }

  async function updatePiece(artist: AuthedArtist, input: PieceUpdate): Promise<StudioOk | StudioFailure> {
    const title = input.title.trim()
    if (!title) return failure(400, 'Give the work a title')

    const shopUrl = input.shopUrl?.trim() || null
    if (shopUrl && !deps.isHttpUrl(shopUrl)) {
      return failure(400, 'The shop link must start with http:// or https://')
    }

    const wallpaperUrl = input.wallpaperUrl?.trim() || null
    if (wallpaperUrl && !deps.isHttpUrl(wallpaperUrl)) {
      return failure(400, 'The wallpaper link must start with http:// or https://')
    }

    const updated = await core.query<{ id: string }>(
      `update pieces
          set title = $3, description = $4, shop_url = $5, wallpaper_url = $6
        where id = $1 and artist_id = $2
        returning id`,
      [input.id, artist.id, title, input.description.trim(), shopUrl, wallpaperUrl],
    )
    if (updated.length === 0) return failure(404, 'That painting no longer exists')
    return { ok: true }
  }

  async function createCode(artist: AuthedArtist, rawPlacement: string): Promise<StudioOk<{ token: string }> | StudioFailure> {
    const placement = rawPlacement.trim()
    if (!placement) return failure(400, 'Give the code a place')

    const existing = await core.queryOne<{ token: string }>(
      `select token from qr_tokens
        where artist_id = $1 and placement = $2 and revoked_at is null`,
      [artist.id, placement],
    )
    if (existing) return failure(409, 'You already have a code for that placement')

    return { ok: true, token: await core.ensureQrToken(artist.id, placement) }
  }

  async function placePainting(pieceId: string, target: string): Promise<StudioOk<{ label?: string }> | StudioFailure> {
    if (!pieceId) return failure(400, 'Choose a painting first')

    if (target === 'none') {
      const result = await core.placePainting(pieceId, null)
      return result.ok ? { ok: true } : placeFailure(result.reason)
    }

    const [location, spot] = target.split('|')
    const state = (await core.locationStates()).find((candidate) => candidate.id === location)
    if (!state) return failure(400, 'Choose where it should hang')

    const result = await core.placePainting(
      pieceId,
      state.kind === 'row'
        ? { location, after: spot === 'end' ? null : spot }
        : { location, spot },
    )
    return result.ok ? { ok: true, label: state.label } : placeFailure(result.reason)
  }

  return {
    session,
    signIn,
    async signOut(token: string): Promise<void> {
      await core.destroySession(token)
    },
    updatePiece,
    async deletePiece(artist: AuthedArtist, id: string): Promise<StudioOk> {
      await core.deletePiece(artist.id, id)
      return { ok: true }
    },
    async publish(artist: AuthedArtist): Promise<StudioOk<{ checks: PublishCheck[] }> | StudioFailure> {
      const report = await core.publishArtist(artist.id)
      if (!report.passed) {
        return { ok: false, status: 400, error: 'Not quite ready — see the checklist', checks: report.checks }
      }
      await core.republishArtist(artist.id)
      return { ok: true, checks: report.checks }
    },
    async unpublish(artist: AuthedArtist): Promise<StudioOk> {
      await core.unpublishArtist(artist.id)
      return { ok: true }
    },
    createCode,
    async deleteCode(artist: AuthedArtist, token: string): Promise<StudioOk> {
      await core.revokeQrToken(artist.id, token)
      return { ok: true }
    },
    async hideGuestNote(id: string): Promise<StudioOk> {
      await core.hideGuestNote(id)
      return { ok: true }
    },
    async setBugReportResolved(id: string, resolved: boolean): Promise<StudioOk> {
      await core.setBugReportResolved(id, resolved)
      return { ok: true }
    },
    placePainting,
    async nudgeInRow(location: string, pieceId: string, by: 'up' | 'down'): Promise<StudioOk | StudioFailure> {
      const result = await core.nudgeInRow(location, pieceId, by === 'up' ? -1 : 1)
      if (result.ok) return { ok: true }
      return result.reason === 'not_found'
        ? failure(404, 'That location no longer exists')
        : failure(400, `Could not move it (${result.reason})`)
    },
    async publishLocation(location: string): Promise<StudioOk<{ label: string }> | StudioFailure> {
      const state = (await core.locationStates()).find((candidate) => candidate.id === location)
      if (!state) return failure(404, 'That location no longer exists')
      if (!(await core.publishLocation(location))) return failure(400, `Could not publish ${state.label}`)
      return { ok: true, label: state.label }
    },
    async discardLocation(location: string): Promise<StudioOk | StudioFailure> {
      const result = await core.discardLocation(location)
      if (result.ok) return { ok: true }
      return result.reason === 'not_found' ? failure(404, 'That location no longer exists') : failure(400, `Could not discard (${result.reason})`)
    },
    async saveDoors(doors: MuseumDoor[] | unknown): Promise<StudioOk | StudioFailure> {
      if (!Array.isArray(doors)) return failure(400, 'Send the doors as a list')
      return (await core.saveDoorsDraft(doors)) ? { ok: true } : failure(400, 'The doors could not be saved')
    },
    async publishDoors(): Promise<StudioOk> {
      await core.publishDoors()
      return { ok: true }
    },
    async discardDoors(): Promise<StudioOk> {
      await core.discardDoors()
      return { ok: true }
    },
    /** Mirrors the web's non-atomic "publish all": each waiting location, then the doors. */
    async publishAll(): Promise<StudioOk | StudioFailure> {
      for (const state of await core.locationStates()) {
        if (state.unpublished && !(await core.publishLocation(state.id))) {
          return failure(400, `Could not publish ${state.label}`)
        }
      }
      if ((await core.doorsState()).unpublished) await core.publishDoors()
      return { ok: true }
    },
  }
}
