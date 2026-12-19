import { env } from '../infra/env.ts'
import { query, queryOne, transaction } from '../infra/db.ts'
import { FRAME_AVIF_SINCE, framePngUrls, framePxPerUnit } from '../media/collage.ts'
import { hallVariants, previewDerivative } from '../media/derivatives.ts'
import { frameAvifKey, getStorage } from '../media/storage.ts'
import { orderedPaintings, parsePlacements } from '../rooms/placements.ts'
import { MAX_STANDS } from './gallery.ts'
import type { Derivative, HallPieceDto, HallSliceDto, HallSlotDto, HallWithdrawnSlotDto, StableHallSliceDto } from '../types.ts'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export interface EpochRow {
  id: number
  seed: number
  display_count: number
  sealed_at: Date
}

export async function sealEpoch(): Promise<EpochRow> {
  const hall = await queryOne<{ published: unknown }>(
    `select published from rooms where slug = 'hall'`,
  )
  const placed = hall ? parsePlacements(hall.published) : null
  const refs = placed ? orderedPaintings(placed) : []

  let candidates: { id: string }[]
  if (refs.length > 0) {
    const ids = refs.filter((ref) => UUID.test(ref))
    const live =
      ids.length === 0
        ? []
        : await query<{ id: string }>(
            `select p.id
               from pieces p
               join artists a on a.id = p.artist_id
              where p.id = any($1::uuid[])
                and a.status = 'live'
                and p.flattened_key is not null
                ${env.hallOwnerEmail ? 'and a.email = $2' : ''}`,
            env.hallOwnerEmail ? [ids, env.hallOwnerEmail] : [ids],
          )
    const byId = new Map(live.map((row) => [row.id, row]))
    candidates = ids.flatMap((id) => {
      const row = byId.get(id)
      return row ? [row] : []
    })
  } else {
    candidates = await query<{ id: string }>(
      `select p.id
         from pieces p
         join artists a on a.id = p.artist_id
        where a.status = 'live'
          and p.flattened_key is not null
          and p.order_index between 1 and $1
          ${env.hallOwnerEmail ? `and a.email = $2` : ''}
        order by p.order_index, p.created_at`,
      env.hallOwnerEmail ? [MAX_STANDS, env.hallOwnerEmail] : [MAX_STANDS],
    )
  }

  const seed = Math.floor(Math.random() * 0x7fffffff)
  const order = candidates.map((row) => row.id)

  return transaction(async (client) => {
    const { rows } = await client.query<EpochRow>(
      `insert into museum_epochs (seed, display_count)
       values ($1, $2)
       returning id, seed, display_count, sealed_at`,
      [seed, order.length],
    )
    const epoch = rows[0]

    await client.query(
      `insert into epoch_slots (epoch_id, index, piece_id)
       select $1, ordinality - 1, piece_id
         from unnest($2::uuid[]) with ordinality as t(piece_id, ordinality)`,
      [epoch.id, order],
    )

    return epoch
  })
}

async function currentEpoch(): Promise<EpochRow | null> {
  return queryOne<EpochRow>(
    `select id, seed, display_count, sealed_at
       from museum_epochs
      order by id desc
      limit 1`,
  )
}

export async function epochById(id: number): Promise<EpochRow | null> {
  return queryOne<EpochRow>(
    `select id, seed, display_count, sealed_at
       from museum_epochs
      where id = $1`,
    [id],
  )
}

export async function ensureEpoch(): Promise<EpochRow> {
  return (await currentEpoch()) ?? (await sealEpoch())
}

interface SliceRow {
  index: number
  total: number
  artist_id: string
  slug: string
  display_name: string
  statement: string
  piece_id: string
  title: string
  description: string
  flattened_key: string
  flattened_width: number
  flattened_height: number
  flattened_version: number
  flattened_thumbhash: string | null
  derivatives: Derivative[] | null
}

/** One visible slot as GET /api/hall returns it. */
function slotOf(row: SliceRow, storage: ReturnType<typeof getStorage>): HallSlotDto {
  const preview = previewDerivative(row.derivatives)
  const variants = hallVariants(row.derivatives)
  const display: HallPieceDto = {
    pieceId: row.piece_id,
    artistId: row.artist_id,
    slug: row.slug,
    artistName: row.display_name,
    title: row.title,
    statement: row.statement,
    description: row.description,
    canvas: {
      w: row.flattened_width / framePxPerUnit(row.flattened_version),
      h: row.flattened_height / framePxPerUnit(row.flattened_version),
    },
    image: {
      url: storage.urlFor(row.flattened_key),
      avifUrl:
        row.flattened_version >= FRAME_AVIF_SINCE
          ? storage.urlFor(frameAvifKey(row.flattened_key))
          : undefined,
      pngUrls: framePngUrls(row.flattened_key, row.flattened_version, storage) ?? undefined,
      thumbhash: row.flattened_thumbhash ?? undefined,
      width: row.flattened_width,
      height: row.flattened_height,
      preview: preview
        ? { url: storage.urlFor(preview.key), width: preview.width, height: preview.height }
        : undefined,
      variants: variants.length
        ? variants.map((v) => ({ url: storage.urlFor(v.key), width: v.width, height: v.height, bytes: v.bytes ?? 0 }))
        : undefined,
    },
  }
  return { index: row.index, display }
}

export async function getHallSlice(
  epoch: EpochRow,
  fromIndex: number,
  limit: number,
): Promise<HallSliceDto> {
  const storage = getStorage()

  const [rows, revision] = await Promise.all([query<SliceRow>(
    `with visible as (
       select (row_number() over (order by s.index) - 1)::int as index,
              count(*) over ()::int as total,
              a.id            as artist_id,
              a.slug,
              a.display_name,
              a.statement,
              p.id            as piece_id,
              p.title,
              p.description,
              p.flattened_key,
              p.flattened_width,
              p.flattened_height,
              p.flattened_version,
              p.flattened_thumbhash,
              asset.derivatives
         from epoch_slots s
         join pieces   p on p.id = s.piece_id
         join artists  a on a.id = p.artist_id
         left join assets asset on asset.id = p.asset_id
        where s.epoch_id = $1
          and a.status = 'live'
          and p.flattened_key is not null
          -- Read-time takedown. Outside the epoch snapshot on purpose.
          and not exists (
            select 1 from suppressions sup
             where (sup.subject_type = 'artist' and sup.subject_id = a.id)
                or (sup.subject_type = 'piece'  and sup.subject_id = p.id)
          )
     )
     select * from visible
      where index >= $2
      order by index
      limit $3`,
    [epoch.id, fromIndex, limit],
  ), hallRevision(epoch.id)])

  const totalSlots = rows[0]?.total ?? fromIndex

  const slots = rows.map((row) => slotOf(row, storage))

  const lastIndex = slots.length > 0 ? slots[slots.length - 1].index : fromIndex - 1
  const nextIndex = lastIndex + 1 < totalSlots ? lastIndex + 1 : null

  return { epochId: epoch.id, revision, slots, nextIndex, totalSlots }
}

/**
 * One value for everything a client shows of the epoch's hall (plan 4.5): it changes when any slot's
 * frame, text, artist status or takedown changes, and is equal otherwise, so a client holding cached
 * pages compares it instead of refetching them.
 */
export async function hallRevision(epochId: number): Promise<string> {
  const row = await queryOne<{ hash: string | null }>(
    `select md5(string_agg(
              (s.index, p.id, p.title, p.description, p.flattened_key, p.flattened_version,
               p.flattened_width, p.flattened_height, p.flattened_thumbhash,
               a.id, a.status, a.slug, a.display_name, a.statement,
               exists (select 1 from suppressions sup
                        where (sup.subject_type = 'artist' and sup.subject_id = a.id)
                           or (sup.subject_type = 'piece'  and sup.subject_id = p.id)))::text,
              ',' order by s.index)) as hash
       from epoch_slots s
       join pieces  p on p.id = s.piece_id
       join artists a on a.id = p.artist_id
      where s.epoch_id = $1`,
    [epochId],
  )
  return `${epochId}-${row?.hash ?? 'empty'}`
}

/**
 * The hall with stable slot indices (plan 4.5): every slot of the epoch keeps its own index, and a slot
 * whose work is no longer on view comes back as withdrawn, keeping its size, so a client paging through
 * the hall never skips or repeats a piece when one is taken down mid-visit. getHallSlice renumbers the
 * visible slots instead, as older clients expect.
 */
export async function getStableHallSlice(epoch: EpochRow, fromIndex: number, limit: number): Promise<StableHallSliceDto> {
  const [rows, revision] = await Promise.all([query<SliceRow & { visible: boolean }>(
    `with slots as (
       select s.index,
              count(*) over ()::int as total,
              a.id            as artist_id,
              a.slug,
              a.display_name,
              a.statement,
              p.id            as piece_id,
              p.title,
              p.description,
              p.flattened_key,
              p.flattened_width,
              p.flattened_height,
              p.flattened_version,
              p.flattened_thumbhash,
              asset.derivatives,
              (a.status = 'live' and p.flattened_key is not null and not exists (
                 select 1 from suppressions sup
                  where (sup.subject_type = 'artist' and sup.subject_id = a.id)
                     or (sup.subject_type = 'piece'  and sup.subject_id = p.id)
              )) as visible
         from epoch_slots s
         join pieces   p on p.id = s.piece_id
         join artists  a on a.id = p.artist_id
         left join assets asset on asset.id = p.asset_id
        where s.epoch_id = $1
     )
     select * from slots where index >= $2 order by index limit $3`,
    [epoch.id, fromIndex, limit],
  ), hallRevision(epoch.id)])
  const totalSlots = rows[0]?.total ?? fromIndex
  const shown = new Set(rows.filter((row) => row.visible).map((row) => row.index))
  const storage = getStorage()
  const slots = rows.map((row): HallSlotDto | HallWithdrawnSlotDto => {
    if (shown.has(row.index)) return slotOf(row, storage)
    const framed = row.flattened_width && row.flattened_height && row.flattened_version
    return {
      index: row.index,
      display: null,
      withdrawn: true,
      canvas: framed
        ? { w: row.flattened_width / framePxPerUnit(row.flattened_version), h: row.flattened_height / framePxPerUnit(row.flattened_version) }
        : null,
    }
  })
  const lastIndex = slots.length > 0 ? slots[slots.length - 1].index : fromIndex - 1
  const nextIndex = lastIndex + 1 < totalSlots ? lastIndex + 1 : null
  return { epochId: epoch.id, revision, slots, nextIndex, totalSlots }
}
