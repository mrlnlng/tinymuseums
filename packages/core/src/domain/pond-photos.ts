import { randomUUID } from 'node:crypto'
import { env } from '../infra/env.ts'
import { query, transaction } from '../infra/db.ts'
import { getStorage } from '../media/storage.ts'
import { pondKeepsakeItem } from '../economy/pond.ts'

export const POND_PHOTO_LIMIT = 24
export const POND_PHOTO_MAX_BYTES = 1_500_000

export const POND_PHOTO_PLACES = ['hall', 'atelier', 'pond', 'personal'] as const
export type PondPhotoPlace = (typeof POND_PHOTO_PLACES)[number]

export function isPondPhotoPlace(value: unknown): value is PondPhotoPlace {
  return typeof value === 'string' && (POND_PHOTO_PLACES as readonly string[]).includes(value)
}

/** An absent place is the pond (the old route); anything else not in POND_PHOTO_PLACES is invalid. */
export function resolvePondPhotoPlace(value: unknown): PondPhotoPlace | null {
  if (value === undefined || value === null) return 'pond'
  return isPondPhotoPlace(value) ? value : null
}

export interface PondPhoto {
  id: string
  url: string
  at: string
  place: PondPhotoPlace | null
}

export type AddPondPhotoResult =
  | { ok: true; photo: PondPhoto; repeated?: true }
  | { ok: false; error: 'no_camera' | 'invalid' | 'too_large' | 'album_full' }

interface PhotoRow {
  id: string
  key: string
  at: Date
  place: PondPhotoPlace | null
}

function isJpeg(body: Buffer): boolean {
  return body.length > 3 && body[0] === 0xff && body[1] === 0xd8 && body[2] === 0xff
}

// Through the app's media route, which checks the owner, rather than the public media CDN.
function view(row: PhotoRow): PondPhoto {
  return { id: row.id, url: `${env.publicBaseUrl}/api/media/${row.key}`, at: row.at.toISOString(), place: row.place ?? null }
}

export async function listPondPhotos(memberId: string): Promise<PondPhoto[]> {
  const rows = await query<PhotoRow>(
    `select id, key, at, place from pond_photos where member_id = $1 order by at desc`,
    [memberId],
  )
  return rows.map(view)
}

const REPEAT_SQL = `select id, key, at, place from pond_photos where member_id = $1 and request_key = $2`

/**
 * requestKey: the client's Idempotency-Key. An upload repeated with the same key (a retry after a lost
 * answer) returns the photo already saved, with `repeated: true`, and stores nothing new.
 */
export async function addPondPhoto(
  memberId: string,
  body: Buffer,
  requestKey: string | null = null,
  place: PondPhotoPlace | null = null,
): Promise<AddPondPhotoResult> {
  const resolved = resolvePondPhotoPlace(place)
  if (resolved === null) return { ok: false, error: 'invalid' }
  if (body.length > POND_PHOTO_MAX_BYTES) return { ok: false, error: 'too_large' }
  if (!isJpeg(body)) return { ok: false, error: 'invalid' }
  if (requestKey !== null) {
    const [earlier] = await query<PhotoRow>(REPEAT_SQL, [memberId, requestKey])
    if (earlier) return { ok: true, photo: view(earlier), repeated: true }
  }

  const key = `members/${memberId}/photos/${randomUUID()}.jpg`
  const storage = getStorage()
  await storage.put(key, body, 'image/jpeg')
  try {
    const result = await transaction(async (client): Promise<AddPondPhotoResult> => {
      await client.query(`select pg_advisory_xact_lock(hashtext($1))`, [`pond-photos:${memberId}`])
      // Again under the lock: two retries racing each other save one photo.
      if (requestKey !== null) {
        const again = await client.query<PhotoRow>(REPEAT_SQL, [memberId, requestKey])
        if (again.rows[0]) return { ok: true, photo: view(again.rows[0]), repeated: true }
      }
      // The pond is photographed only with the pond's camera keepsake; other rooms need only a member.
      if (resolved === 'pond') {
        const camera = await client.query(`select 1 from wallet_items where member_id = $1 and item_id = $2`, [
          memberId,
          pondKeepsakeItem('camera'),
        ])
        if (camera.rows.length === 0) return { ok: false, error: 'no_camera' }
      }
      const count = await client.query<{ n: number }>(`select count(*)::int as n from pond_photos where member_id = $1`, [memberId])
      if (count.rows[0].n >= POND_PHOTO_LIMIT) return { ok: false, error: 'album_full' }
      const inserted = await client.query<PhotoRow>(
        `insert into pond_photos (member_id, key, request_key, place) values ($1, $2, $3, $4) returning id, key, at, place`,
        [memberId, key, requestKey, resolved],
      )
      return { ok: true, photo: view(inserted.rows[0]) }
    })
    if (!result.ok || result.repeated) await storage.remove(key)
    return result
  } catch (error) {
    await storage.remove(key).catch(() => {})
    throw error
  }
}

export async function deletePondPhoto(memberId: string, photoId: string): Promise<boolean> {
  const rows = await query<{ key: string }>(
    `delete from pond_photos where id = $1 and member_id = $2 returning key`,
    [photoId, memberId],
  )
  if (rows.length === 0) return false
  await getStorage().remove(rows[0].key)
  return true
}

/** The member row's cascade drops the records; this clears the files they pointed at. */
export async function removePondPhotoFiles(memberId: string): Promise<void> {
  const rows = await query<{ key: string }>(`select key from pond_photos where member_id = $1`, [memberId])
  const storage = getStorage()
  await Promise.all(rows.map((row) => storage.remove(row.key).catch(() => {})))
}
