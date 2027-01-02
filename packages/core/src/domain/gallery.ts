import { query, queryOne } from '../infra/db.ts'
import { enqueue } from '../infra/jobs.ts'
import { pickDerivative } from '../media/derivatives.ts'
import { frameAvifKey, getStorage } from '../media/storage.ts'
import type { Derivative } from '../types.ts'

export const MAX_STANDS = 30

export interface GalleryPiece {
  id: string
  title: string
  description: string
  orderIndex: number
  shopUrl: string | null
  wallpaperUrl: string | null
  status: string | null
  error: string | null
  imageUrl: string | null
  /** The picture's width over its height, when it has been processed. */
  aspect: number | null
  framed: boolean
}

interface GalleryRow {
  id: string
  title: string
  description: string
  order_index: number
  shop_url: string | null
  wallpaper_url: string | null
  status: string | null
  error: string | null
  derivatives: Derivative[] | null
  framed: boolean
}

/** Any paintings by id, whoever painted them: what a room holds may come from before the studio had one owner. */
export async function piecesById(ids: readonly string[]): Promise<GalleryPiece[]> {
  if (ids.length === 0) return []
  const rows = await query<GalleryRow>(
    `select p.id, p.title, p.description, p.order_index, p.shop_url, p.wallpaper_url,
            a.status, a.error, a.derivatives, (p.flattened_key is not null) as framed
       from pieces p
       left join assets a on a.id = p.asset_id
      where p.id = any($1::uuid[])`,
    [ids],
  )
  return rows.map(toPiece)
}

function toPiece(row: GalleryRow): GalleryPiece {
  const small = pickDerivative(row.derivatives ?? [], 0)
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    orderIndex: row.order_index,
    shopUrl: row.shop_url,
    wallpaperUrl: row.wallpaper_url,
    status: row.status,
    error: row.error,
    imageUrl: small ? getStorage().urlFor(small.key) : null,
    aspect: small && small.height > 0 ? small.width / small.height : null,
    framed: row.framed,
  }
}

export async function getGallery(
  artistId: string,
): Promise<{ arranged: GalleryPiece[]; storage: GalleryPiece[] }> {
  const rows = await query<GalleryRow>(
    `select p.id, p.title, p.description, p.order_index, p.shop_url, p.wallpaper_url,
            a.status, a.error, a.derivatives,
            (p.flattened_key is not null) as framed
       from pieces p
       left join assets a on a.id = p.asset_id
      where p.artist_id = $1
      order by p.order_index, p.created_at`,
    [artistId],
  )

  const arranged: GalleryPiece[] = []
  const storage: GalleryPiece[] = []
  for (const row of rows) {
    const piece = toPiece(row)
    if (row.order_index >= 1 && row.order_index <= MAX_STANDS) arranged.push(piece)
    else storage.push(piece)
  }
  return { arranged, storage }
}

export async function deletePiece(artistId: string, pieceId: string): Promise<void> {
  const piece = await queryOne<{
    asset_id: string | null
    flattened_key: string | null
    sketch_key: string | null
    order_index: number
  }>(
    `select asset_id, flattened_key, sketch_key, order_index from pieces where id = $1 and artist_id = $2`,
    [pieceId, artistId],
  )
  if (!piece) return

  await query(`delete from pieces where id = $1 and artist_id = $2`, [pieceId, artistId])
  if (piece.order_index >= 1 && piece.order_index <= MAX_STANDS) {
    await enqueue('seal_epoch', { reason: 'rearranged' })
  }

  const storage = getStorage()
  if (piece.flattened_key) {
    await storage.remove(piece.flattened_key).catch(() => {})
    await storage.remove(frameAvifKey(piece.flattened_key)).catch(() => {})
  }
  if (piece.sketch_key) await storage.remove(piece.sketch_key).catch(() => {})

  if (piece.asset_id) {
    const refs = await queryOne<{ n: number }>(
      `select count(*)::int as n from pieces where asset_id = $1`,
      [piece.asset_id],
    )
    if ((refs?.n ?? 0) === 0) {
      const asset = await queryOne<{ storage_key: string; derivatives: Derivative[] | null }>(
        `select storage_key, derivatives from assets where id = $1`,
        [piece.asset_id],
      )
      if (asset) {
        await query(`delete from assets where id = $1`, [piece.asset_id])
        const keys = [asset.storage_key, ...(asset.derivatives ?? []).map((d) => d.key)]
        await Promise.all(keys.map((key) => storage.remove(key).catch(() => {})))
      }
    }
  }
}
