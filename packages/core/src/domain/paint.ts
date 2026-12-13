import type { PoolClient } from 'pg'
import { transaction } from '../infra/db.ts'
import { CANVASES, WELL_COUNT } from '../paint/canvas.ts'
import { PIGMENTS, tubeCu } from '../paint/pigments.ts'
import { mixSplit, reduceRecipe, topUp, validRecipe, type Pot, type Recipe } from '../paint/pots.ts'

/** Paint inventory: tubes, canvases, the starter kit, easel slots and the member-wide pots (spec 3.3, 9.1). */

export const BASE_EASEL_SLOTS = 2
export const MAX_BUY_QTY = 10
export const EASEL_ITEMS = ['easel:3', 'easel:4', 'easel:5', 'easel:6'] as const
/** One tube each of Lemon Yellow, Warm Red, Sky Blue, Titanium White and Lamp Black, plus a Postcard canvas. */
export const STARTER_KIT = { tubes: [0, 1, 2, 3, 4], canvases: ['postcard'] } as const

export interface PaintState {
  /** cu per pigment id (only pigments the member has a row for). */
  tubes: Record<number, number>
  canvases: Record<string, number>
  /** One entry per well; null is an empty well. */
  pots: (Pot | null)[]
  starterKitClaimed: boolean
  /** Base slots plus owned easel:3..6 items. */
  easelSlots: number
}

export type PaintError = 'unknown_item' | 'bad_qty' | 'insufficient' | 'already_claimed'
export type MixError = 'bad_well' | 'bad_recipe' | 'bad_units' | 'no_paint' | 'well_busy' | 'pot_full'
export type PaintResult = { state: PaintState } | { error: PaintError }
export type MixResult = { state: PaintState } | { error: MixError }
export type ScrapePotResult = { state: PaintState } | { error: 'bad_well' | 'empty' | 'stale' }

const isCanvasId = (id: string): id is keyof typeof CANVASES => Object.hasOwn(CANVASES, id)
const isWell = (w: unknown): w is number => typeof w === 'number' && Number.isInteger(w) && w >= 0 && w < WELL_COUNT

async function lockWallet(client: PoolClient, memberId: string): Promise<void> {
  await client.query(`insert into wallets (member_id) values ($1) on conflict do nothing`, [memberId])
  await client.query(`select balance from wallets where member_id = $1 for update`, [memberId])
}

async function addTube(client: PoolClient, memberId: string, pigmentId: number, cu: number): Promise<void> {
  await client.query(
    `insert into paint_tubes (member_id, pigment_id, cu) values ($1, $2, $3)
     on conflict (member_id, pigment_id) do update set cu = paint_tubes.cu + excluded.cu`,
    [memberId, pigmentId, cu],
  )
}

async function addCanvas(client: PoolClient, memberId: string, canvasId: string, count: number): Promise<void> {
  await client.query(
    `insert into paint_canvases (member_id, canvas_id, count) values ($1, $2, $3)
     on conflict (member_id, canvas_id) do update set count = paint_canvases.count + excluded.count`,
    [memberId, canvasId, count],
  )
}

async function paintState(client: PoolClient, memberId: string): Promise<PaintState> {
  const tubes: Record<number, number> = {}
  const canvases: Record<string, number> = {}
  const pots: (Pot | null)[] = Array.from({ length: WELL_COUNT }, () => null)
  const [t, c, p, k, e] = await Promise.all([
    client.query<{ pigment_id: number; cu: number }>(`select pigment_id, cu from paint_tubes where member_id = $1`, [memberId]),
    client.query<{ canvas_id: string; count: number }>(`select canvas_id, count from paint_canvases where member_id = $1`, [memberId]),
    client.query<{ well: number; recipe: Recipe; cu: number }>(
      `select well, recipe, cu from paint_pots where member_id = $1 and cu > 0`,
      [memberId],
    ),
    client.query(`select 1 from paint_starter_kits where member_id = $1`, [memberId]),
    client.query<{ n: number }>(
      `select count(*)::int as n from wallet_items where member_id = $1 and item_id = any($2::text[])`,
      [memberId, EASEL_ITEMS],
    ),
  ])
  for (const r of t.rows) tubes[r.pigment_id] = r.cu
  for (const r of c.rows) canvases[r.canvas_id] = r.count
  for (const r of p.rows) pots[r.well] = { recipe: r.recipe, cu: r.cu }
  return {
    tubes,
    canvases,
    pots,
    starterKitClaimed: k.rows.length > 0,
    easelSlots: BASE_EASEL_SLOTS + e.rows[0]!.n,
  }
}

export async function getPaintState(memberId: string): Promise<PaintState> {
  return transaction((client) => paintState(client, memberId))
}

/** Free, once per member. A second claim changes nothing. */
export async function claimStarterKit(memberId: string): Promise<PaintResult> {
  return transaction(async (client) => {
    const claimed = await client.query(
      `insert into paint_starter_kits (member_id) values ($1) on conflict do nothing returning member_id`,
      [memberId],
    )
    if (claimed.rows.length === 0) return { error: 'already_claimed' }
    for (const id of STARTER_KIT.tubes) await addTube(client, memberId, id, tubeCu(PIGMENTS[id]!))
    for (const id of STARTER_KIT.canvases) await addCanvas(client, memberId, id, 1)
    return { state: await paintState(client, memberId) }
  })
}

/** item is 'tube:<pigmentId>' or 'canvas:<canvasId>'; qty 1..10. The wallet row is locked, then spent with a guard. */
export async function buyPaint(memberId: string, item: string, qty: number): Promise<PaintResult> {
  if (typeof item !== 'string') return { error: 'unknown_item' }
  const [kind, id = ''] = item.split(':')
  let price: number
  let pigmentId = -1
  if (kind === 'tube' && /^\d+$/.test(id) && PIGMENTS[Number(id)]) {
    pigmentId = Number(id)
    price = PIGMENTS[pigmentId]!.price
  } else if (kind === 'canvas' && isCanvasId(id)) {
    price = CANVASES[id].price
  } else {
    return { error: 'unknown_item' }
  }
  if (!Number.isInteger(qty) || qty < 1 || qty > MAX_BUY_QTY) return { error: 'bad_qty' }
  const total = price * qty
  return transaction(async (client) => {
    await lockWallet(client, memberId)
    const spent = await client.query(
      `update wallets set balance = balance - $2 where member_id = $1 and balance >= $2 returning balance`,
      [memberId, total],
    )
    if (spent.rows.length === 0) return { error: 'insufficient' }
    if (kind === 'tube') await addTube(client, memberId, pigmentId, tubeCu(PIGMENTS[pigmentId]!) * qty)
    else await addCanvas(client, memberId, id, qty)
    return { state: await paintState(client, memberId) }
  })
}

/**
 * Mixes `units` of `recipe` into a well: a new pot in an empty well, or a top-up of the same recipe. Tubes are debited per
 * mixSplit; tube rows (in pigment order) and the well row are locked, and any failure leaves everything unchanged.
 */
export async function mixPot(memberId: string, well: number, recipe: Recipe, units: number): Promise<MixResult> {
  if (!isWell(well)) return { error: 'bad_well' }
  if (!validRecipe(recipe)) return { error: 'bad_recipe' }
  return transaction(async (client) => {
    await client.query(
      `insert into paint_pots (member_id, well) values ($1, $2) on conflict do nothing`,
      [memberId, well],
    )
    const ids = recipe.map(([id]) => id).sort((a, b) => a - b)
    const tubes = await client.query<{ pigment_id: number; cu: number }>(
      `select pigment_id, cu from paint_tubes
        where member_id = $1 and pigment_id = any($2::int[]) order by pigment_id for update`,
      [memberId, ids],
    )
    const have = new Map(tubes.rows.map((r) => [r.pigment_id, r.cu]))
    const potRow = await client.query<{ recipe: Recipe; cu: number }>(
      `select recipe, cu from paint_pots where member_id = $1 and well = $2 for update`,
      [memberId, well],
    )
    const row = potRow.rows[0]!
    const pot: Pot | null = row.cu > 0 ? { recipe: row.recipe, cu: row.cu } : null
    const res = topUp(pot, recipe, units)
    if ('error' in res) {
      if (res.error === 'bad_units') return { error: 'bad_units' }
      return { error: res.error === 'cap' ? 'pot_full' : 'well_busy' }
    }
    const split = mixSplit(recipe, units)
    for (let i = 0; i < recipe.length; i++) {
      if ((have.get(recipe[i]![0]) ?? 0) < split[i]!) return { error: 'no_paint' }
    }
    for (let i = 0; i < recipe.length; i++) {
      await client.query(
        `update paint_tubes set cu = cu - $3 where member_id = $1 and pigment_id = $2`,
        [memberId, recipe[i]![0], split[i]],
      )
    }
    await client.query(
      `update paint_pots set recipe = $3::jsonb, cu = $4, updated_at = now() where member_id = $1 and well = $2`,
      [memberId, well, JSON.stringify(reduceRecipe(recipe)), res.pot.cu],
    )
    return { state: await paintState(client, memberId) }
  })
}

/**
 * Empties a well. lostCu must equal the pot's current cu (proof the player saw the loss). The paint is gone for good, and
 * strokes drawn before the scrape can no longer be undone: the undo floor of the member's active paintings is raised to
 * their stroke count so a refund can never land in a pot with a different recipe.
 */
export async function scrapePot(memberId: string, well: number, lostCu: number): Promise<ScrapePotResult> {
  if (!isWell(well)) return { error: 'bad_well' }
  return transaction(async (client) => {
    const { rows } = await client.query<{ cu: number }>(
      `select cu from paint_pots where member_id = $1 and well = $2 for update`,
      [memberId, well],
    )
    if (!rows[0] || rows[0].cu === 0) return { error: 'empty' }
    if (rows[0].cu !== lostCu) return { error: 'stale' }
    await client.query(
      `update paint_pots set recipe = '[]'::jsonb, cu = 0, updated_at = now() where member_id = $1 and well = $2`,
      [memberId, well],
    )
    await client.query(
      `update paintings set undo_floor = stroke_count where painter_id = $1 and status = 'active'`,
      [memberId],
    )
    return { state: await paintState(client, memberId) }
  })
}
