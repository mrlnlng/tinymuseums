import type { AuthedArtist } from '@tiny/core'

/**
 * The painting upload's business rules (SA-07), shared by the web editor's two REST calls and
 * the game Studio. The binary PUT itself is not here: the browser (or the HTML5 file-picker
 * overlay in `lua/studio_upload.lua`) sends the file to the presigned URL, then registers it.
 *
 * The three calls the web has always made are unchanged:
 *   1. `presign`   -> POST /api/studio/uploads/presign { contentType, digest, bytes }
 *   2. PUT <presigned URL> with the returned headers
 *   3. `createPiece` -> POST /api/studio/pieces { contentType, digest, title, description?, … }
 */

export interface PresignedUpload {
  url: string
  key: string
  headers: Record<string, string>
  expiresAt: string
}

export interface UploadLimits {
  allowed: boolean
  retryAfterSeconds: number
}

/** The subset of @tiny/core the upload needs; tests supply a fake. */
export interface UploadCore {
  presignUpload: (artistId: string, mime: string, digest: string, bytes: number) => Promise<PresignedUpload>
  registerUpload: (artistId: string, mime: string, digest: string) => Promise<string>
  UploadRejected: new (message?: string) => Error
  hit: (bucket: string, limit: { limit: number; windowSeconds: number }) => Promise<UploadLimits>
  queryOne: <T>(sql: string, params: unknown[]) => Promise<T | null>
}

export interface UploadServiceDeps {
  core: UploadCore
  isHttpUrl: (value: string) => boolean
}

export interface PresignInput {
  contentType: string
  digest: string
  bytes: number
}

export interface PieceInput {
  contentType: string
  digest: string
  title: string
  description?: string
  shopUrl?: string | null
  wallpaperUrl?: string | null
}

export type UploadFailureStatus = 400 | 429

export interface UploadFailure {
  ok: false
  status: UploadFailureStatus
  error: string
  retryAfterSeconds?: number
}

export type UploadPresign = { ok: true } & PresignedUpload
export type UploadPiece = { ok: true; pieceId: string | null }

export interface UploadService {
  presign: (artist: AuthedArtist, input: PresignInput) => Promise<UploadPresign | UploadFailure>
  createPiece: (artist: AuthedArtist, input: PieceInput) => Promise<UploadPiece | UploadFailure>
}

/** The rate limit both upload routes have always used: 60 uploads per artist per hour. */
export const UPLOAD_LIMIT = { limit: 60, windowSeconds: 60 * 60 }

function limited(limits: UploadLimits): UploadFailure | null {
  if (limits.allowed) return null
  return {
    ok: false,
    status: 429,
    error: 'Too many uploads for now. Try again a little later.',
    retryAfterSeconds: limits.retryAfterSeconds,
  }
}

function rejected(core: UploadCore, error: unknown): UploadFailure | null {
  if (error instanceof core.UploadRejected) return { ok: false, status: 400, error: error.message }
  return null
}

export function createUploadService(deps: UploadServiceDeps): UploadService {
  const { core } = deps

  async function presign(artist: AuthedArtist, input: PresignInput): Promise<UploadPresign | UploadFailure> {
    const blocked = limited(await core.hit(`presign:artist:${artist.id}`, UPLOAD_LIMIT))
    if (blocked) return blocked
    try {
      const presigned = await core.presignUpload(artist.id, input.contentType, input.digest, input.bytes)
      return { ok: true, ...presigned }
    } catch (error) {
      const failure = rejected(core, error)
      if (failure) return failure
      throw error
    }
  }

  async function createPiece(artist: AuthedArtist, input: PieceInput): Promise<UploadPiece | UploadFailure> {
    const blocked = limited(await core.hit(`piece:artist:${artist.id}`, UPLOAD_LIMIT))
    if (blocked) return blocked

    const title = String(input.title ?? '').trim()
    if (!title) return { ok: false, status: 400, error: 'Give the work a title' }

    const shopUrl = String(input.shopUrl ?? '').trim() || null
    if (shopUrl && !deps.isHttpUrl(shopUrl)) {
      return { ok: false, status: 400, error: 'The shop link must start with http:// or https://' }
    }
    const wallpaperUrl = String(input.wallpaperUrl ?? '').trim() || null
    if (wallpaperUrl && !deps.isHttpUrl(wallpaperUrl)) {
      return { ok: false, status: 400, error: 'The wallpaper link must start with http:// or https://' }
    }

    let assetId: string
    try {
      assetId = await core.registerUpload(artist.id, input.contentType, input.digest)
    } catch (error) {
      const failure = rejected(core, error)
      if (failure) return failure
      throw error
    }

    const next = await core.queryOne<{ next: number }>(
      `select case
                when coalesce(max(order_index), 0) >= 30 then 0
                else coalesce(max(order_index), 0) + 1
              end::int as next
         from pieces where artist_id = $1`,
      [artist.id],
    )
    const piece = await core.queryOne<{ id: string }>(
      `insert into pieces (artist_id, asset_id, title, description, order_index, shop_url, wallpaper_url)
       values ($1, $2, $3, $4, $5, $6, $7)
       returning id`,
      [artist.id, assetId, title, String(input.description ?? '').trim(), next?.next ?? 0, shopUrl, wallpaperUrl],
    )
    return { ok: true, pieceId: piece?.id ?? null }
  }

  return { presign, createPiece }
}
