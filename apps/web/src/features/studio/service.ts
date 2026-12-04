import type { AuthedArtist, GuestNotePageDto, MuseumDoor } from '@tiny/core'
import { studioGuestNotes } from './guestboard-service.ts'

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

/** A painting as the overview previews it, without the editing fields nobody reads there. */
export interface OverviewPiece {
  /** Null for an empty fixed frame. */
  id: string | null
  title: string
  imageUrl: string | null
  aspect: number | null
  /** The fixed frame this preview stands in, when the room has spots rather than a row. */
  spotId: string | null
}

export interface OverviewRoom {
  id: string
  label: string
  kind: 'row' | 'spots' | 'doors'
  /** Paintings in the draft (a row's length, or how many spots hold one). */
  paintings: number
  /** Fixed frames in the room (0 for a row). */
  frames: number
  emptyFrames: number
  doors: number
  unpublished: boolean
  href: string
  preview: OverviewPiece[]
}

export interface OverviewWaiting {
  id: string
  label: string
  href: string
}

export interface OverviewEmptyFrame {
  locationId: string
  locationLabel: string
  spotId: string
  label: string
  href: string
}

export interface OverviewProblemPiece {
  id: string
  title: string
  imageUrl: string | null
  problems: string[]
  href: string
}

/** Everything `/studio` shows, composed once for both the web page and the REST route. */
export interface StudioOverview {
  artist: StudioArtist
  /** The artist wall is not live yet: visitors do not see these paintings in the hall. */
  hidden: boolean
  waiting: {
    total: number
    locations: OverviewWaiting[]
    doors: boolean
  }
  counts: {
    paintings: number
    hanging: number
    storage: number
    emptyFrames: number
    missingDetails: number
    wallViews: number
    openBugs: number
  }
  rooms: OverviewRoom[]
  needsLook: {
    emptyFrames: OverviewEmptyFrame[]
    paintings: OverviewProblemPiece[]
  }
  links: Record<'overview' | 'upload' | 'hang' | 'doors' | 'paintings' | 'visits' | 'analytics' | 'guestboard' | 'bugs' | 'performance' | 'museum' | 'webStudio', string>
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
  overview(artist: AuthedArtist): Promise<StudioOverview>
  signIn(input: SignInInput): Promise<StudioOk<{ token: string; expiresAt: Date; artist: AuthedArtist }> | StudioFailure>
  signOut(token: string): Promise<void>
  updatePiece(artist: AuthedArtist, input: PieceUpdate): Promise<StudioOk | StudioFailure>
  deletePiece(artist: AuthedArtist, id: string): Promise<StudioOk>
  publish(artist: AuthedArtist): Promise<StudioOk<{ checks: PublishCheck[] }> | StudioFailure>
  unpublish(artist: AuthedArtist): Promise<StudioOk>
  createCode(artist: AuthedArtist, placement: string): Promise<StudioOk<{ token: string }> | StudioFailure>
  deleteCode(artist: AuthedArtist, token: string): Promise<StudioOk>
  listGuestNotes(options?: { cursor?: string | null }): Promise<GuestNotePageDto>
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

  /**
   * The overview's counts, status and links. The web page and `GET /api/studio/overview` read this
   * same object, so a change to what "waiting" or "needs a look" means happens in one place.
   */
  async function overview(artist: AuthedArtist): Promise<StudioOverview> {
    const [gallery, states, doors, stats, openBugs] = await Promise.all([
      core.getGallery(artist.id),
      core.locationStates(),
      core.doorsState(),
      core.analyticsFor(artist.id),
      core.countOpenBugReports(),
    ])

    const works = [...gallery.arranged, ...gallery.storage]
    const hungIds = states.flatMap((state) => [...state.row, ...state.spots.flatMap((spot) => (spot.pieceId ? [spot.pieceId] : []))])
    const others = await core.piecesById(hungIds.filter((id) => !works.some((work) => work.id === id)))
    const byId = new Map([...works, ...others].map((work) => [work.id, work]))
    const ready = works.filter((work) => work.status === 'ready')
    const hung = new Set(states.flatMap((state) => [...state.row, ...state.spots.map((spot) => spot.pieceId)]))
    const stored = ready.filter((work) => !hung.has(work.id))
    const emptyFrames = states.flatMap((state) =>
      state.spots.filter((spot) => !spot.pieceId).map((spot) => ({ state, spot })),
    )
    const problems = (work: (typeof works)[number]) => [
      !work.shopUrl ? 'no shop link' : null,
      work.description.trim().length < 20 ? 'description too short' : null,
      !hung.has(work.id) ? 'in storage' : null,
    ].filter((problem): problem is string => problem !== null)
    const needLook = ready.filter((work) => problems(work).length > 0)
    const waitingLocations = states.filter((state) => state.unpublished)
    const doorCount = (room: string) => doors.draft.filter((door) => door.room === room).length
    const preview = (id: string): OverviewPiece | null => {
      const work = byId.get(id)
      if (!work) return null
      return { id: work.id, title: work.title, imageUrl: work.imageUrl, aspect: work.aspect, spotId: null }
    }

    const rooms: OverviewRoom[] = states.map((state) => ({
      id: state.id,
      label: state.label,
      kind: state.kind,
      paintings: state.kind === 'row' ? state.row.length : state.spots.filter((spot) => spot.pieceId).length,
      frames: state.kind === 'spots' ? state.spots.length : 0,
      emptyFrames: state.kind === 'spots' ? state.spots.filter((spot) => !spot.pieceId).length : 0,
      doors: doorCount(state.id),
      unpublished: state.unpublished,
      href: `/studio/hang?room=${state.id}`,
      preview: state.kind === 'row'
        ? state.row.slice(0, 4).flatMap((id) => {
            const piece = preview(id)
            return piece ? [piece] : []
          })
        : state.spots.map((spot) => {
            const piece = spot.pieceId ? preview(spot.pieceId) : null
            return piece
              ? { ...piece, spotId: spot.id }
              : { id: null, title: 'Empty frame', imageUrl: null, aspect: null, spotId: spot.id }
          }),
    }))
    // The pond has no frames, only doors; it is still one of the overview's rooms.
    const pond: OverviewRoom = {
      id: 'pond',
      label: 'The pond',
      kind: 'doors',
      paintings: 0,
      frames: 0,
      emptyFrames: 0,
      doors: doorCount('pond'),
      unpublished: false,
      href: '/studio/doors?room=pond',
      preview: [],
    }

    return {
      artist: session(artist),
      hidden: artist.status !== 'live',
      waiting: {
        total: waitingLocations.length + (doors.unpublished ? 1 : 0),
        locations: waitingLocations.map((state) => ({
          id: state.id,
          label: state.label,
          href: `/studio/hang?room=${state.id}`,
        })),
        doors: doors.unpublished,
      },
      counts: {
        paintings: ready.length,
        hanging: ready.length - stored.length,
        storage: stored.length,
        emptyFrames: emptyFrames.length,
        missingDetails: ready.filter((work) => !work.shopUrl || work.description.trim().length < 20).length,
        wallViews: stats.displayViews,
        openBugs,
      },
      rooms: [...rooms, pond],
      needsLook: {
        emptyFrames: emptyFrames.map(({ state, spot }) => ({
          locationId: state.id,
          locationLabel: state.label,
          spotId: spot.id,
          label: spot.label,
          href: `/studio/hang?room=${state.id}`,
        })),
        paintings: needLook.map((work) => ({
          id: work.id,
          title: work.title,
          imageUrl: work.imageUrl,
          problems: problems(work),
          href: `/studio/paintings?id=${work.id}`,
        })),
      },
      links: {
        overview: '/studio',
        upload: '/studio/paintings?id=new',
        hang: '/studio/hang',
        doors: '/studio/doors',
        paintings: '/studio/paintings',
        visits: '/studio/visits',
        analytics: '/studio/analytics',
        guestboard: '/studio/guestboard',
        bugs: '/studio/bugs',
        performance: '/studio/performance',
        museum: '/museum',
        webStudio: '/studio',
      },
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
    overview,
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
    listGuestNotes: studioGuestNotes(core.listGuestNotes),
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
