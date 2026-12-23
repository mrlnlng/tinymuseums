import type { PoolClient } from 'pg'
import { STARTER_PROPS } from '../economy/catalog.ts'
import { env } from '../infra/env.ts'
import { query, queryOne, transaction } from '../infra/db.ts'
import { mulberry32 } from '../infra/random.ts'
import {
  SHOW_ART_TO_VISITORS,
  isArtRef,
  parsePlacements,
  validatePlacements,
  type Placement,
  type PlacementOwnership,
} from '../rooms/placements.ts'
import { FULL_ROOM_WIDTH, roomSizeFor, sizedTheme } from '../rooms/sizes.ts'
import { THEMES, type ThemeId } from '../rooms/themes.ts'
import { STARTER_DUST, dustSpotsFor, isRepair, isSweepId, sweptPlacements, withoutFreeMesses, type DustSpot } from '../rooms/work.ts'
import { getPaintState, PORTFOLIO_CAP } from './paint.ts'
import { countEaselUse, hungPaintings } from './paint-wall.ts'
import { nameOf } from './members.ts'
import { sealEpoch } from './epoch.ts'
import { advent, hungTreats } from '../slots/advent.ts'

/** The member's own Christmas tree (slots/advent.ts): owned by starting the hunt, not through the wallet. */
const ADVENT_TREE = 'advent-tree'

export type RoomKind = 'shared' | 'personal'
/** 'open' is the sign on the door: anyone may come in, whether or not the owner is there. */
export type RoomVisibility = 'private' | 'open'

export interface RoomRow {
  slug: string
  theme: ThemeId
  kind: RoomKind
  ownerMemberId: string | null
  visibility: RoomVisibility
  draft: Placement[]
  draftVersion: number
  published: Placement[]
  publishedAt: Date | null
  /** When the broom last finished; dust grows from here. */
  lastSweptAt: Date | null
}

export interface RoomAccess {
  memberId?: string | null
  isOwnerArtist?: boolean
  /** The room a verified visit pass lets this visitor into (presence ticket.ts verifyPass). */
  passRoom?: string | null
}

export type SaveDraftResult =
  | { ok: true; version: number }
  | { ok: false; reason: 'conflict'; version: number; draft: Placement[] }
  | { ok: false; reason: string; id?: string }

interface RoomDbRow {
  slug: string
  theme: string
  kind: RoomKind
  ownerMemberId: string | null
  visibility: RoomVisibility
  draft: unknown
  draftVersion: number
  published: unknown
  publishedAt: Date | null
  lastSweptAt: Date | null
  sweptDustIds: string[]
}

const ROOM_COLUMNS = `slug, theme, kind,
  owner_member_id as "ownerMemberId", visibility, draft, draft_version as "draftVersion", published,
  published_at as "publishedAt", last_swept_at as "lastSweptAt", swept_dust_ids as "sweptDustIds"`

const SLUG_CHARS = 'abcdefghijklmnopqrstuvwxyz0123456789'

/** The old boards over the closet's far end were retired; rooms saved with them lose them on read. */
function withoutBoards(placements: Placement[] | null): Placement[] | null {
  return placements && placements.filter((p) => !(p.kind === 'mess' && p.ref === 'boards'))
}

function toRoom(row: RoomDbRow): RoomRow {
  return {
    slug: row.slug,
    theme: row.theme as ThemeId,
    kind: row.kind,
    ownerMemberId: row.ownerMemberId,
    visibility: row.visibility,
    draft: withoutBoards(parsePlacements(row.draft)) ?? [],
    draftVersion: row.draftVersion,
    published: withoutBoards(parsePlacements(row.published)) ?? [],
    publishedAt: row.publishedAt,
    lastSweptAt: row.lastSweptAt,
  }
}

function roomSlug(): string {
  const random = mulberry32(Math.floor(Math.random() * 0xffffffff))
  let slug = 'r-'
  for (let i = 0; i < 8; i++) slug += SLUG_CHARS[Math.floor(random() * SLUG_CHARS.length)]
  return slug
}

const starterDustIds = new Set(STARTER_DUST.map((p) => p.id))

/** The furnished but dusty closet a new player starts with. */
function starterPlacements(): Placement[] {
  return [
    { id: 'finish-wallpaper', kind: 'finish', ref: 'wallpaper-starter-cream', zone: 'wallpaper', x: 0 },
    { id: 'finish-baseboard', kind: 'finish', ref: 'baseboard-short', zone: 'baseboard', x: 0 },
    { id: 'starter-cupboard', kind: 'prop', ref: 'starter-cupboard', zone: 'floor', x: 2.94, d: 0.15 },
    { id: 'starter-succulent', kind: 'prop', ref: 'starter-succulent', zone: 'top', x: 2.94, on: 'starter-cupboard', s: 0, o: 0.5 },
    { id: 'starter-shelf', kind: 'prop', ref: 'wall-shelf', zone: 'wall', x: 4.27, y: 1.4 },
    { id: 'starter-window', kind: 'prop', ref: 'starter-window', zone: 'wall', x: 5.93, y: 0.73 },
    ...STARTER_DUST,
  ]
}

export async function getRoom(slug: string): Promise<RoomRow | null> {
  const row = await queryOne<RoomDbRow>(`select ${ROOM_COLUMNS} from rooms where slug = $1`, [slug])
  return row ? toRoom(row) : null
}

export type SweepResult =
  | { ok: true; swept: string[]; version: number }
  | { ok: false; reason: 'not_found' | 'forbidden' | 'nothing_to_sweep' }

/**
 * The broom's write: removes the swept free junk from the draft and the published room, and records
 * the sweep time dust grows from. It never charges anything; paid damage is untouched.
 */
export async function sweepRoom(
  slug: string,
  ids: readonly string[],
  can: RoomAccess,
  now: Date = new Date(),
  done = true,
): Promise<SweepResult> {
  const swept = [...new Set(ids)].filter(isSweepId)
  return transaction(async (client) => {
    const { rows: [row] } = await client.query<RoomDbRow>(
      `select ${ROOM_COLUMNS} from rooms where slug = $1 for update`, [slug],
    )
    if (!row) return { ok: false, reason: 'not_found' }
    const room = toRoom(row)
    if (!canEdit(room, can)) return { ok: false, reason: 'forbidden' }
    if (swept.length === 0) return { ok: false, reason: 'nothing_to_sweep' }

    const drop = new Set(swept)
    let sweptDustIds: string[] = []
    if (!done) {
      const { rows: [size] } = await client.query<{ items: string[] }>(
        `select array(select item_id from wallet_items where member_id = $1 and item_id like 'room:%') as items`,
        [room.ownerMemberId],
      )
      const width = roomSizeFor(size?.items ?? []).width
      const present = new Set(dustSpotsFor(slug, room.published, row.lastSweptAt, now, width).map((spot) => spot.id))
      sweptDustIds = [...new Set([...row.sweptDustIds, ...swept.filter((id) => id.startsWith('dust-') && present.has(id))])]
    }
    const { rows: [updated] } = await client.query<{ draftVersion: number }>(
      `update rooms
          set draft = $2::jsonb, published = $3::jsonb, draft_version = draft_version + 1,
              last_swept_at = case when $5 then $4 else last_swept_at end,
              swept_dust_ids = $6, updated_at = now()
        where slug = $1 returning draft_version as "draftVersion"`,
      [slug, JSON.stringify(sweptPlacements(room.draft, drop)), JSON.stringify(sweptPlacements(room.published, drop)), now, done, sweptDustIds],
    )
    return { ok: true, swept, version: updated!.draftVersion }
  })
}

export type RepairResult =
  | { ok: true; version: number }
  | { ok: false; reason: 'not_found' | 'forbidden' }

/** Fix a single worn spot in both room versions without publishing any unrelated edits. */
export async function repairRoom(slug: string, id: string, actor: RoomAccess): Promise<RepairResult> {
  return transaction(async (client) => {
    const { rows: [row] } = await client.query<RoomDbRow>(
      `select ${ROOM_COLUMNS} from rooms where slug = $1 for update`, [slug],
    )
    if (!row || row.kind !== 'personal') return { ok: false, reason: 'not_found' }
    const room = toRoom(row)
    if (!canEdit(room, actor)) return { ok: false, reason: 'forbidden' }

    const keep = (p: Placement) => p.id !== id || p.kind !== 'mess' || !isRepair(p.ref)
    const draft = room.draft.filter(keep)
    const published = room.published.filter(keep)
    if (draft.length === room.draft.length && published.length === room.published.length) {
      return { ok: true, version: room.draftVersion }
    }
    const { rows: [updated] } = await client.query<{ draftVersion: number }>(
      `update rooms set draft = $2::jsonb, published = $3::jsonb,
                        draft_version = draft_version + 1, updated_at = now()
        where slug = $1 returning draft_version as "draftVersion"`,
      [slug, JSON.stringify(draft), JSON.stringify(published)],
    )
    return { ok: true, version: updated!.draftVersion }
  })
}

/**
 * For trying the closet on a test deployment: the member's room goes back to a new closet. Things
 * they own stay owned; only the room's size and arrangement reset. Callers must refuse this outside
 * test deployments.
 */
export async function restartInCloset(memberId: string): Promise<RoomRow> {
  const room = await personalRoomFor(memberId)
  return transaction(async (client) => {
    await client.query(`select pg_advisory_xact_lock(hashtext($1))`, [`personal-room:${memberId}`])
    // Sizes and paid cleaning go back, with their stamps, so the closet can be grown and cleaned again.
    await client.query(`insert into wallets (member_id) values ($1) on conflict do nothing`, [memberId])
    await client.query(`select balance from wallets where member_id = $1 for update`, [memberId])
    const refunded = await client.query<{ price: number }>(
      `delete from wallet_items where member_id = $1 and (item_id like 'room:%' or item_id like 'clean:%') returning price`,
      [memberId],
    )
    const refund = refunded.rows.reduce((sum, row) => sum + Number(row.price), 0)
    if (refund > 0) await client.query(`update wallets set balance = balance + $2 where member_id = $1`, [memberId, refund])
    await client.query(
      `insert into wallet_items (member_id, item_id, price) values ($1, 'room:closet', 0)`,
      [memberId],
    )
    const placements = JSON.stringify(starterPlacements())
    const updated = await client.query<RoomDbRow>(
      `update rooms
          set draft = $2::jsonb, published = $2::jsonb, draft_version = draft_version + 1,
              published_at = now(), last_swept_at = now(), swept_dust_ids = '{}', updated_at = now()
        where slug = $1
        returning ${ROOM_COLUMNS}`,
      [room.slug, placements],
    )
    return toRoom(updated.rows[0])
  })
}

export async function personalRoomFor(memberId: string): Promise<RoomRow> {
  return transaction(async (client) => {
    await client.query(`select pg_advisory_xact_lock(hashtext($1))`, [`personal-room:${memberId}`])
    const existing = await client.query<RoomDbRow>(
      `select ${ROOM_COLUMNS} from rooms where kind = 'personal' and owner_member_id = $1`,
      [memberId],
    )
    // Rooms from before closets were already full size; a new one starts as the closet.
    const size = existing.rows[0] ? 'room:studio' : 'room:closet'
    const sized = await client.query(
      `select 1 from wallet_items where member_id = $1 and item_id like 'room:%' limit 1`,
      [memberId],
    )
    if (sized.rows.length === 0) {
      await client.query(
        `insert into wallet_items (member_id, item_id, price) values ($1, $2, 0) on conflict do nothing`,
        [memberId, size],
      )
    }
    for (const itemId of STARTER_PROPS) {
      await client.query(
        `insert into wallet_items (member_id, item_id, price) values ($1, $2, 0)
         on conflict do nothing`,
        [memberId, itemId],
      )
    }

    if (existing.rows[0]) return toRoom(existing.rows[0])

    const placements = JSON.stringify(starterPlacements())
    let row: RoomDbRow | undefined
    for (let attempt = 0; attempt < 10 && !row; attempt++) {
      const inserted = await client.query<RoomDbRow>(
        `insert into rooms (slug, theme, kind, owner_member_id, draft, published, published_at, last_swept_at)
         values ($1, 'cozy', 'personal', $2, $3::jsonb, $3::jsonb, now(), now())
         on conflict (slug) do nothing
         returning ${ROOM_COLUMNS}`,
        [roomSlug(), memberId, placements],
      )
      row = inserted.rows[0]
    }
    if (!row) throw new Error('could not allocate a room slug')
    return toRoom(row)
  })
}

export function canView(room: RoomRow, access: RoomAccess): boolean {
  if (room.kind === 'shared' || room.visibility === 'open') return true
  // The owner said "Let them in": a closed room admits the pass's bearer for its minute.
  if (room.kind === 'personal' && access.passRoom === room.slug) return true
  return Boolean(access.memberId && room.ownerMemberId === access.memberId)
}

export function canEdit(room: RoomRow, access: RoomAccess): boolean {
  if (room.kind === 'shared') return access.isOwnerArtist === true
  return access.memberId !== null && access.memberId !== undefined && room.ownerMemberId === access.memberId
}

/** The paintings a museum room may hold: the hall owner's, once framed. */
export async function hangablePaintings(client?: PoolClient): Promise<Set<string>> {
  const sql = `select p.id from pieces p
       join artists a on a.id = p.artist_id
      where p.flattened_key is not null
        ${env.hallOwnerEmail ? 'and a.email = $1' : ''}`
  const params = env.hallOwnerEmail ? [env.hallOwnerEmail] : []
  const paintings = client ? (await client.query<{ id: string }>(sql, params)).rows
    : await query<{ id: string }>(sql, params)
  return new Set(paintings.map((row) => row.id))
}

async function ownershipFor(client: PoolClient, room: RoomRow): Promise<PlacementOwnership & { width: number }> {
  const owned = new Set<string>()
  if (room.kind === 'personal' && room.ownerMemberId) {
    const { rows } = await client.query<{ item_id: string }>(
      `select item_id from wallet_items where member_id = $1`,
      [room.ownerMemberId],
    )
    for (const row of rows) owned.add(row.item_id)
    const { rows: [hunt] } = await client.query<{ doc: unknown }>(
      `select doc from member_slots where member_id = $1 and slot = $2`,
      [room.ownerMemberId, advent.name],
    )
    if (hunt && advent.parse(hunt.doc)?.started) owned.add(`prop:${ADVENT_TREE}`)
  }

  const art = new Set<string>()
  if (room.kind === 'personal' && room.ownerMemberId) {
    const { rows } = await client.query<{ id: string }>(
      `select id from paintings where owner_id = $1
        and ((status = 'signed' and hidden_at is null)
          or (status in ('appraising', 'signed') and id::text = any($2::text[])))
        for share`,
      [room.ownerMemberId, [...hungPaintings(room.draft)]],
    )
    for (const row of rows) art.add(row.id)
  }

  const pieces = await hangablePaintings(client)
  return {
    ownsArtwork: (paintingId) => art.has(paintingId),
    ownsProp: (propId) => {
      const easel = /^easel-([3-6])$/.exec(propId)
      return owned.has(easel ? `easel:${easel[1]}` : `prop:${propId}`)
    },
    hasPainting: (pieceId) => pieces.has(pieceId),
    ownsFinish: (finishId) => owned.has(`finish:${finishId}`),
    width: room.kind === 'personal' ? roomSizeFor(owned).width : FULL_ROOM_WIDTH,
  }
}

/** `expectedVersion` is the draft version the editor last loaded; a newer one on the server is a conflict. */
export async function saveDraft(
  slug: string,
  placements: unknown,
  can: RoomAccess = {},
  expectedVersion?: number,
): Promise<SaveDraftResult> {
  return transaction(async (client) => {
    const { rows: [saved] } = await client.query<RoomDbRow>(
      `select ${ROOM_COLUMNS} from rooms where slug = $1 for update`, [slug],
    )
    if (!saved) return { ok: false, reason: 'not_found' }
    const room = toRoom(saved)
    if (('memberId' in can || 'isOwnerArtist' in can) && !canEdit(room, can)) {
      return { ok: false, reason: 'forbidden' }
    }
    if (expectedVersion !== undefined && expectedVersion !== room.draftVersion) {
      return { ok: false, reason: 'conflict', version: room.draftVersion, draft: room.draft }
    }

    const submitted = parsePlacements(placements)
    if (!submitted) return { ok: false, reason: 'invalid' }
    const formerDamage = new Map(room.draft.filter((p) => p.kind === 'mess' && isRepair(p.ref)).map((p) => [p.id, p.ref]))
    const parsed = room.kind === 'personal'
      ? submitted.filter((p) => !starterDustIds.has(p.id) && (p.kind !== 'mess' || !isRepair(p.ref) || formerDamage.get(p.id) === p.ref))
      : submitted
    // These spots are swept through their own endpoint. The editor never receives them in its draft.
    if (room.kind === 'personal') {
      parsed.push(...room.draft.filter((p) => p.kind === 'mess' && starterDustIds.has(p.id)))
    }
    const theme = THEMES[room.theme]
    if (!theme) return { ok: false, reason: 'unknown_theme' }

    const ownership = await ownershipFor(client, room)
    const result = validatePlacements(sizedTheme(theme, ownership.width), parsed, ownership, room.draft)
    if (!result.ok) return result
    if (room.kind === 'personal' && room.ownerMemberId) {
      const before = hungPaintings(room.draft)
      const after = hungPaintings(parsed)
      if (before.size !== after.size || [...after].some((id) => !before.has(id))) {
        const use = await countEaselUse(client, room.ownerMemberId, room)
        if (after.size > before.size && use.active + after.size > (await getPaintState(room.ownerMemberId, client)).easelSlots) {
          return { ok: false, reason: 'easels_full' }
        }
        if (after.size < before.size && use.portfolio + before.size - after.size > PORTFOLIO_CAP) {
          return { ok: false, reason: 'portfolio_full' }
        }
      }
    }
    const { rows: [updated] } = await client.query<{ draftVersion: number }>(
      `update rooms set draft = $2::jsonb, draft_version = draft_version + 1, updated_at = now()
        where slug = $1 returning draft_version as "draftVersion"`,
      [slug, JSON.stringify(parsed)],
    )
    return { ok: true, version: updated!.draftVersion }
  })
}

/** With `expectedVersion`, publishes only if the draft is still the one the editor saw. */
export async function publish(slug: string, expectedVersion?: number): Promise<RoomRow | null> {
  const row = await queryOne<RoomDbRow>(
    `update rooms
        set published = draft, published_at = now(), updated_at = now()
      where slug = $1 and ($2::integer is null or draft_version = $2)
      returning ${ROOM_COLUMNS}`,
    [slug, expectedVersion ?? null],
  )
  if (!row) return null
  if (row.slug === 'hall') await sealEpoch()
  return toRoom(row)
}

export async function setOpen(slug: string, open: boolean): Promise<RoomRow | null> {
  const row = await queryOne<RoomDbRow>(
    `update rooms
        set visibility = $2, updated_at = now()
      where slug = $1 and kind = 'personal'
      returning ${ROOM_COLUMNS}`,
    [slug, open ? 'open' : 'private'],
  )
  return row ? toRoom(row) : null
}

/** The member's own room slug, without creating one. */
export async function homeSlugOf(memberId: string): Promise<string | null> {
  const row = await queryOne<{ slug: string }>(
    `select slug from rooms where kind = 'personal' and owner_member_id = $1`,
    [memberId],
  )
  return row?.slug ?? null
}

export interface RoomPageView {
  slug: string
  theme: ThemeId
  canView: boolean
  canEdit: boolean
  published: Placement[]
  ownerName: string | null
  /** The sign on the door says Open. */
  open: boolean
  /** The room's length; a personal room grows from the closet as it is knocked through. */
  width: number
  /** Dust and cobwebs drawn over the room; free to sweep, and never part of the saved arrangement. */
  dust: DustSpot[]
  /** The owner's hung Advent Hunt treats, when their tree stands in the room. */
  tree?: { day: number; x: number; y: number }[]
}

/**
 * What a room page shows, with access decided in SQL: the owner id never leaves the database, so
 * it cannot end up in a page's payload.
 */
export async function roomPageView(
  slug: string,
  access: RoomAccess,
): Promise<RoomPageView | null> {
  const row = await queryOne<{
    slug: string
    theme: string
    published: unknown
    visibleArt: string[]
    artInfo: { ref: string; title: string | null; display_name: string | null; name_seed: number | null }[] | null
    canView: boolean
    canEdit: boolean
    open: boolean
    display_name: string | null
    name_seed: number | null
    sizes: string[] | null
    lastSweptAt: Date | null
    sweptDustIds: string[]
    advent: unknown
  }>(
    `select r.slug, r.theme, r.published, r.last_swept_at as "lastSweptAt", r.swept_dust_ids as "sweptDustIds",
            (r.kind = 'shared'
              or ($2::uuid is not null and r.owner_member_id = $2::uuid)
              or r.visibility = 'open'
              or (r.kind = 'personal' and $4::text is not null and r.slug = $4::text)) as "canView",
            r.visibility = 'open' as open,
            ((r.kind = 'shared' and $3::boolean)
              or (r.kind = 'personal' and $2::uuid is not null and r.owner_member_id = $2::uuid)) as "canEdit",
            m.display_name, m.name_seed,
            array(select 'art:' || p.id from paintings p
                   where p.owner_id = r.owner_member_id and p.hidden_at is null
                     and p.status = 'signed') as "visibleArt",
            (select json_agg(json_build_object('ref', 'art:' || p.id, 'title', p.title,
                                               'display_name', pm.display_name, 'name_seed', pm.name_seed))
               from paintings p left join members pm on pm.id = p.painter_id
              where p.owner_id = r.owner_member_id and p.hidden_at is null
                and p.status = 'signed') as "artInfo",
            (select array_agg(w.item_id) from wallet_items w
              where w.member_id = r.owner_member_id and w.item_id like 'room:%') as sizes,
            (select s.doc from member_slots s where s.member_id = r.owner_member_id and s.slot = 'advent') as advent
       from rooms r
       left join members m on m.id = r.owner_member_id
      where r.slug = $1`,
    [slug, access.memberId ?? null, access.isOwnerArtist === true, access.passRoom ?? null],
  )
  if (!row) return null
  const width = row.theme === 'cozy' ? roomSizeFor(row.sizes ?? []).width : FULL_ROOM_WIDTH
  const saved = parsePlacements(row.published) ?? []
  const info = new Map((row.artInfo ?? []).map((a) => [a.ref, a]))
  // A visible painting carries its title and the painter's public display name (never for hidden ones).
  const withArtInfo = (p: Placement): Placement => {
    const a = p.kind === 'painting' && isArtRef(p.ref) ? info.get(p.ref) : undefined
    if (!a) return p
    const painter = a.display_name !== null || a.name_seed !== null ? nameOf(a).name : null
    return { ...p, ...(a.title ? { title: a.title } : {}), ...(painter ? { painterName: painter } : {}) }
  }
  const hunt = row.canView && saved.some((p) => p.kind === 'prop' && p.ref === ADVENT_TREE) ? advent.parse(row.advent) : null
  return {
    slug: row.slug,
    theme: row.theme as ThemeId,
    canView: row.canView,
    canEdit: row.canEdit,
    published: row.canView
      ? withoutFreeMesses(saved).filter((p) => row.canEdit || !(p.kind === 'painting' && isArtRef(p.ref))
          || (SHOW_ART_TO_VISITORS && row.visibleArt.includes(p.ref))).map(withArtInfo)
      : [],
    ownerName: row.canView && (row.display_name !== null || row.name_seed !== null) ? nameOf(row).name : null,
    open: row.open,
    width,
    dust: row.canView && row.theme === 'cozy' ? dustSpotsFor(row.slug, saved, row.lastSweptAt, new Date(), width)
      .filter((spot) => !row.sweptDustIds.includes(spot.id)) : [],
    ...(hunt ? { tree: hungTreats(hunt) } : {}),
  }
}
