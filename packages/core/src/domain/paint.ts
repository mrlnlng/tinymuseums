import type { PoolClient } from 'pg'
import { transaction } from '../infra/db.ts'
import { enqueue } from '../infra/jobs.ts'
import { CANVASES, SHOP_CANVAS_IDS, WELL_COUNT } from '../paint/canvas.ts'
import { priceOf } from '../economy/catalog.ts'
import { PAINTINGS_PER_TUBE, pigmentOf } from '../paint/pigments.ts'
import { reduceRecipe, validRecipe, type Recipe } from '../paint/pots.ts'
import { countEaselUse, hangOnWall, hungPaintings, lockPaintRoom, takeOffWall, type WallSpot } from './paint-wall.ts'
import { MAX_BYTES, MAX_STROKES, decodeStrokes, encodeStrokes, type Stroke } from '../paint/strokes.ts'

/** Paint inventory: tubes, canvases, the starter kit, easel slots and the member-wide pots (spec 3.3, 9.1). */

export const BASE_EASEL_SLOTS = 2
export const SOTHEBYS_SALE_PRICE = 50
export const MAX_BUY_QTY = 10
export const EASEL_ITEMS = ['easel:3', 'easel:4', 'easel:5', 'easel:6'] as const
/** One tube (5 paintings) each of Primary Yellow, Primary Red, Primary Blue, Zinc White and Ivory Black, plus a Postcard canvas (postcard2). */
export const STARTER_KIT = { tubes: [0, 1, 2, 3, 4], canvases: ['postcard2'] } as const

export interface Well {
  recipe: Recipe
}

export interface PaintState {
  /** Paintings left per pigment id (only pigments the member has a row for). */
  tubes: Record<number, number>
  canvases: Record<string, number>
  /** Non-empty wells only: a well is just a mixed colour. */
  pots: Record<number, Well>
  starterKitClaimed: boolean
  /** Base slots plus owned easel:3..6 items. */
  easelSlots: number
}

export type PaintError = 'unknown_item' | 'bad_qty' | 'insufficient' | 'already_claimed'
export type MixError = 'bad_well' | 'bad_recipe' | 'no_paint'
export type PaintResult = { state: PaintState } | { error: PaintError }
export type MixResult = { state: PaintState } | { error: MixError }
export type ScrapePotResult = { state: PaintState } | { error: 'bad_well' | 'empty' }

const isCanvasId = (id: string): id is keyof typeof CANVASES => Object.hasOwn(CANVASES, id)
const isWell = (w: unknown): w is number => typeof w === 'number' && Number.isInteger(w) && w >= 0 && w < WELL_COUNT

async function lockPaintingSlots(client: PoolClient, memberId: string): Promise<void> {
  await client.query("select pg_advisory_xact_lock(hashtext('painting-slots:' || $1))", [memberId])
}

async function lockWallet(client: PoolClient, memberId: string): Promise<void> {
  await client.query(`insert into wallets (member_id) values ($1) on conflict do nothing`, [memberId])
  await client.query(`select balance from wallets where member_id = $1 for update`, [memberId])
}

async function addTube(client: PoolClient, memberId: string, pigmentId: number, uses: number): Promise<void> {
  await client.query(
    `insert into paint_tubes (member_id, pigment_id, uses) values ($1, $2, $3)
     on conflict (member_id, pigment_id) do update set uses = paint_tubes.uses + excluded.uses`,
    [memberId, pigmentId, uses],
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
  const pots: Record<number, Well> = {}
  const [t, c, p, k, e] = await Promise.all([
    client.query<{ pigment_id: number; uses: number }>(`select pigment_id, uses from paint_tubes where member_id = $1`, [memberId]),
    client.query<{ canvas_id: string; count: number }>(`select canvas_id, count from paint_canvases where member_id = $1`, [memberId]),
    client.query<{ well: number; recipe: Recipe }>(
      `select well, recipe from paint_pots where member_id = $1 and recipe <> '[]'::jsonb`,
      [memberId],
    ),
    client.query(`select 1 from paint_starter_kits where member_id = $1`, [memberId]),
    client.query<{ n: number }>(
      `select count(*)::int as n from wallet_items where member_id = $1 and item_id = any($2::text[])`,
      [memberId, EASEL_ITEMS],
    ),
  ])
  for (const r of t.rows) tubes[r.pigment_id] = r.uses
  for (const r of c.rows) canvases[r.canvas_id] = r.count
  for (const r of p.rows) pots[r.well] = { recipe: r.recipe }
  return {
    tubes,
    canvases,
    pots,
    starterKitClaimed: k.rows.length > 0,
    easelSlots: BASE_EASEL_SLOTS + e.rows[0]!.n,
  }
}

export async function getPaintState(memberId: string, client?: PoolClient): Promise<PaintState> {
  return client ? paintState(client, memberId) : transaction((db) => paintState(db, memberId))
}

/** Free, once per member. A second claim changes nothing. */
export async function claimStarterKit(memberId: string): Promise<PaintResult> {
  return transaction(async (client) => {
    const claimed = await client.query(
      `insert into paint_starter_kits (member_id) values ($1) on conflict do nothing returning member_id`,
      [memberId],
    )
    if (claimed.rows.length === 0) return { error: 'already_claimed' }
    for (const id of STARTER_KIT.tubes) await addTube(client, memberId, id, PAINTINGS_PER_TUBE)
    for (const id of STARTER_KIT.canvases) await addCanvas(client, memberId, id, 1)
    return { state: await paintState(client, memberId) }
  })
}

export const MAX_BASKET_LINES = 40
export const MAX_BASKET_QTY = 20

export interface BasketLine {
  kind: 'tube' | 'canvas' | 'easel'
  id: string
  qty: number
  price: number
}

/** Prices a basket (easels at full price) without touching the database: item is 'tube:<id>', 'canvas:<id>' or 'easel:<3..6>'; qty 1..20 (easels: 1). */
export function priceBasket(items: unknown): { lines: BasketLine[]; total: number } | { error: 'unknown_item' | 'bad_qty' } {
  if (!Array.isArray(items) || items.length < 1 || items.length > MAX_BASKET_LINES) return { error: 'bad_qty' }
  const lines: BasketLine[] = []
  for (const entry of items) {
    if (entry === null || typeof entry !== 'object') return { error: 'unknown_item' }
    const { item, qty } = entry as { item?: unknown; qty?: unknown }
    if (typeof item !== 'string') return { error: 'unknown_item' }
    const [kind, id = ''] = item.split(':')
    let price: number
    if (kind === 'tube' && /^(0|[1-9]\d*)$/.test(id) && pigmentOf(Number(id))) price = pigmentOf(Number(id))!.price
    else if (kind === 'canvas' && isCanvasId(id) && SHOP_CANVAS_IDS.includes(id)) price = CANVASES[id].price
    else if (kind === 'easel' && (EASEL_ITEMS as readonly string[]).includes(item)) price = priceOf(item) ?? 0
    else return { error: 'unknown_item' }
    if (typeof qty !== 'number' || !Number.isInteger(qty) || qty < 1 || qty > (kind === 'easel' ? 1 : MAX_BASKET_QTY)) {
      return { error: 'bad_qty' }
    }
    lines.push({ kind: kind as BasketLine['kind'], id, qty, price })
  }
  return { lines, total: lines.reduce((sum, l) => sum + l.price * l.qty, 0) }
}

/**
 * Buys a whole basket in one transaction under one wallet lock: all lines or nothing. Easels already owned cost nothing
 * and are skipped; new ones are bought in order (3..6). Errors: unknown_item, bad_qty, insufficient.
 */
export async function buyBasket(
  memberId: string,
  items: unknown,
): Promise<{ state: PaintState; balance: number } | { error: PaintError }> {
  const priced = priceBasket(items)
  if ('error' in priced) return priced
  return transaction(async (client) => {
    await lockWallet(client, memberId)
    const owned = new Set(
      (await client.query<{ item_id: string }>(
        `select item_id from wallet_items where member_id = $1 and item_id = any($2::text[])`,
        [memberId, EASEL_ITEMS],
      )).rows.map((r) => r.item_id),
    )
    const easels = [...new Set(priced.lines.filter((l) => l.kind === 'easel').map((l) => `easel:${l.id}`))]
      .filter((id) => !owned.has(id))
      .sort()
    // Extra easels are bought in order: owned plus new must be a prefix of easel:3..6.
    const after = new Set([...owned, ...easels])
    if (!EASEL_ITEMS.slice(0, after.size).every((id) => after.has(id))) return { error: 'unknown_item' as const }
    let total = 0
    for (const l of priced.lines) if (l.kind !== 'easel') total += l.price * l.qty
    for (const id of easels) total += priceOf(id) ?? 0
    const spent = await client.query<{ balance: number }>(
      `update wallets set balance = balance - $2 where member_id = $1 and balance >= $2 returning balance`,
      [memberId, total],
    )
    if (spent.rows.length === 0) return { error: 'insufficient' }
    for (const l of priced.lines) {
      if (l.kind === 'tube') await addTube(client, memberId, Number(l.id), PAINTINGS_PER_TUBE * l.qty)
      else if (l.kind === 'canvas') await addCanvas(client, memberId, l.id, l.qty)
    }
    if (easels.length > 0) {
      await client.query(
        `insert into wallet_items (member_id, item_id, price)
         select $1, item_id, price from unnest($2::text[], $3::integer[]) as pieces(item_id, price)`,
        [memberId, easels, easels.map((id) => priceOf(id) ?? 0)],
      )
    }
    return { state: await paintState(client, memberId), balance: spent.rows[0]!.balance }
  })
}

/** item is 'tube:<pigmentId>' or 'canvas:<canvasId>'; qty 1..10. The wallet row is locked, then spent with a guard. */
export async function buyPaint(memberId: string, item: string, qty: number): Promise<PaintResult> {
  if (typeof item !== 'string') return { error: 'unknown_item' }
  const [kind, id = ''] = item.split(':')
  let price: number
  let pigmentId = -1
  if (kind === 'tube' && /^(0|[1-9]\d*)$/.test(id) && pigmentOf(Number(id))) {
    pigmentId = Number(id)
    price = pigmentOf(pigmentId)!.price
  } else if (kind === 'canvas' && isCanvasId(id) && SHOP_CANVAS_IDS.includes(id)) {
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
    if (kind === 'tube') await addTube(client, memberId, pigmentId, PAINTINGS_PER_TUBE * qty)
    else await addCanvas(client, memberId, id, qty)
    return { state: await paintState(client, memberId) }
  })
}

/** Pigment ids in the recipe that have no paintings left (missing rows count as none). */
async function outOfPaint(client: PoolClient, memberId: string, ids: number[]): Promise<number[]> {
  const { rows } = await client.query<{ pigment_id: number }>(
    `select pigment_id from paint_tubes where member_id = $1 and pigment_id = any($2::int[]) and uses > 0`,
    [memberId, ids],
  )
  const have = new Set(rows.map((r) => r.pigment_id))
  return ids.filter((id) => !have.has(id))
}

/** Sets a well to the (reduced) recipe, overwriting whatever it held. Every pigment in it must have paintings left. */
export async function mixPot(memberId: string, well: number, recipe: Recipe, _units?: number): Promise<MixResult> {
  if (!isWell(well)) return { error: 'bad_well' }
  if (!validRecipe(recipe)) return { error: 'bad_recipe' }
  return transaction(async (client) => {
    if ((await outOfPaint(client, memberId, recipe.map(([id]) => id))).length > 0) return { error: 'no_paint' }
    await client.query(
      `insert into paint_pots (member_id, well, recipe, cu) values ($1, $2, $3::jsonb, 0)
       on conflict (member_id, well) do update set recipe = excluded.recipe, cu = 0, updated_at = now()`,
      [memberId, well, JSON.stringify(reduceRecipe(recipe))],
    )
    return { state: await paintState(client, memberId) }
  })
}

/** Empties a well. Strokes already drawn keep their own recipe snapshots, so nothing else changes. */
export async function scrapePot(memberId: string, well: number, _lostCu?: number): Promise<ScrapePotResult> {
  if (!isWell(well)) return { error: 'bad_well' }
  return transaction(async (client) => {
    const { rows } = await client.query<{ recipe: Recipe }>(
      `select recipe from paint_pots where member_id = $1 and well = $2 for update`,
      [memberId, well],
    )
    if (!rows[0]?.recipe.length) return { error: 'empty' }
    await client.query(
      `update paint_pots set recipe = '[]'::jsonb, cu = 0, updated_at = now() where member_id = $1 and well = $2`,
      [memberId, well],
    )
    return { state: await paintState(client, memberId) }
  })
}

/** Painting: create, stroke batches, undo, scrape canvas, sign (spec 3.3, 4, 5, 9). Paint is spent only at signing. */

/** The portfolio holds up to 24 appraising or signed paintings that are off the wall. */
export const PORTFOLIO_CAP = 24
export const MAX_BATCH_STROKES = 200
export const MAX_BATCH_BYTES = 32 * 1024
export const MAX_UNDO_STROKES = 30
export const MAX_TITLE = 40

export type CreateError = 'bad_canvas' | 'no_slot' | 'no_canvas'
export type StrokesError =
  | 'not_found' | 'not_active' | 'seq_conflict' | 'bad_strokes' | 'batch_too_big' | 'too_many_strokes' | 'too_large'
export type PaintingStrokesResult =
  | { seq: number; strokeCount: number; pots: Record<number, Well> }
  | { error: StrokesError }
  | { error: 'no_paint'; well: number }
export type UndoResult =
  | { seq: number; strokeCount: number; pots: Record<number, Well> }
  | { error: 'not_found' | 'not_active' | 'bad_truncate' | 'below_undo_floor' }
export type CreateResult = { paintingId: string; canvasId: string; state: PaintState } | { error: CreateError }
export type FinishResult = { ok: true } | {
  error: 'not_found' | 'not_active' | 'bad_title' | 'choose_wall_spot' | 'bad_wall_spot' | 'wall_busy'
} | { error: 'no_paint'; pigments: number[] }

interface PaintingRow {
  canvas_id: string
  status: string
  stroke_count: number
  bytes: number
  undo_floor: number
}

/** Locks the member's pot rows (well order) and returns them; always taken before the painting row. */
async function lockPots(client: PoolClient, memberId: string): Promise<Map<number, Recipe>> {
  const { rows } = await client.query<{ well: number; recipe: Recipe }>(
    `select well, recipe from paint_pots where member_id = $1 order by well for update`,
    [memberId],
  )
  return new Map(rows.map((r) => [r.well, r.recipe]))
}

async function lockPainting(client: PoolClient, memberId: string, id: string): Promise<PaintingRow | null> {
  const { rows } = await client.query<PaintingRow>(
    `select canvas_id, status, stroke_count, bytes, undo_floor from paintings
      where id = $1 and painter_id = $2 for update`,
    [id, memberId],
  )
  return rows[0] ?? null
}

async function nextSeq(client: PoolClient, id: string): Promise<number> {
  const { rows } = await client.query<{ n: number }>(
    `select coalesce(max(seq) + 1, 0)::int as n from painting_strokes where painting_id = $1`,
    [id],
  )
  return rows[0]!.n
}

const uuidOk = (id: unknown): id is string =>
  typeof id === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)

/**
 * Starts a canvas when there is an easel slot. A full portfolio is checked when signing.
 * The slot and room locks serialize starts, wall updates and signatures.
 */
export async function createPainting(memberId: string, canvasId: string): Promise<CreateResult> {
  if (typeof canvasId !== 'string' || !isCanvasId(canvasId)) return { error: 'bad_canvas' }
  return transaction(async (client) => {
    await lockPaintingSlots(client, memberId)
    const state = await paintState(client, memberId)
    const room = await lockPaintRoom(client, memberId)
    const use = await countEaselUse(client, memberId, room)
    if (use.active + use.hung >= state.easelSlots) return { error: 'no_slot' }
    const took = await client.query(
      `update paint_canvases set count = count - 1 where member_id = $1 and canvas_id = $2 and count > 0 returning count`,
      [memberId, canvasId],
    )
    if (took.rows.length === 0) return { error: 'no_canvas' }
    const made = await client.query<{ id: string }>(
      `insert into paintings (painter_id, owner_id, canvas_id) values ($1, $1, $2) returning id`,
      [memberId, canvasId],
    )
    return { paintingId: made.rows[0]!.id, canvasId, state: await paintState(client, memberId) }
  })
}

/**
 * Appends one stroke batch. `fromSeq` must be exactly the next batch number, else seq_conflict. The batch is decoded with
 * the canvas bounds and stores a snapshot of the recipe of every well it used; nothing is debited (paint is spent at
 * signing), but each well must hold a recipe whose pigments all have paintings left. All pots lock first (well order),
 * then the painting row; any failure leaves everything unchanged. Wells used come from the decoded strokes.
 */
export async function appendStrokes(
  memberId: string,
  paintingId: string,
  fromSeq: number,
  data: Uint8Array,
): Promise<PaintingStrokesResult> {
  if (!uuidOk(paintingId)) return { error: 'not_found' }
  if (!Number.isInteger(fromSeq) || fromSeq < 0) return { error: 'seq_conflict' }
  if (!(data instanceof Uint8Array) || data.length === 0) return { error: 'bad_strokes' }
  if (data.length > MAX_BATCH_BYTES) return { error: 'batch_too_big' }
  return transaction(async (client) => {
    const pots = await lockPots(client, memberId)
    const p = await lockPainting(client, memberId, paintingId)
    if (!p) return { error: 'not_found' }
    if (p.status !== 'active') return { error: 'not_active' }
    const seq = await nextSeq(client, paintingId)
    if (fromSeq !== seq) return { error: 'seq_conflict' }
    let strokes: Stroke[]
    try {
      const canvas = CANVASES[p.canvas_id as keyof typeof CANVASES]
      strokes = decodeStrokes(data, { w: canvas.w, h: canvas.h })
    } catch (e) {
      const code = e instanceof Error ? e.message : ''
      if (code === 'too_many_strokes' || code === 'too_large') return { error: code }
      return { error: 'bad_strokes' }
    }
    if (strokes.length === 0) return { error: 'bad_strokes' }
    if (strokes.length > MAX_BATCH_STROKES) return { error: 'batch_too_big' }
    if (p.stroke_count + strokes.length > MAX_STROKES) return { error: 'too_many_strokes' }
    if (p.bytes + data.length > MAX_BYTES) return { error: 'too_large' }

    const recipes: Record<number, Recipe> = {}
    const checked = new Set<number>()
    for (const s of strokes) {
      if (checked.has(s.well)) continue
      checked.add(s.well)
      const recipe = pots.get(s.well)
      if (!recipe?.length || (await outOfPaint(client, memberId, recipe.map(([id]) => id))).length > 0) {
        return { error: 'no_paint', well: s.well }
      }
      recipes[s.well] = recipe
    }
    await client.query(
      `insert into painting_strokes (painting_id, seq, data, recipes) values ($1, $2, $3, $4::jsonb)`,
      [paintingId, seq, Buffer.from(data), JSON.stringify(recipes)],
    )
    const strokeCount = p.stroke_count + strokes.length
    await client.query(`update paintings set stroke_count = $2, bytes = bytes + $3 where id = $1`, [
      paintingId,
      strokeCount,
      data.length,
    ])
    return { seq: seq + 1, strokeCount, pots: (await paintState(client, memberId)).pots }
  })
}

/**
 * Truncates the painting to `truncateTo` strokes (at least max(stroke_count - 30, undo_floor)). Nothing was debited, so
 * nothing is refunded. A batch cut in the middle is rewritten with its remaining strokes.
 */
export async function undoStrokes(memberId: string, paintingId: string, truncateTo: number): Promise<UndoResult> {
  if (!uuidOk(paintingId)) return { error: 'not_found' }
  if (!Number.isInteger(truncateTo) || truncateTo < 0) return { error: 'bad_truncate' }
  return transaction(async (client) => {
    const p = await lockPainting(client, memberId, paintingId)
    if (!p) return { error: 'not_found' }
    if (p.status !== 'active') return { error: 'not_active' }
    if (truncateTo > p.stroke_count) return { error: 'bad_truncate' }
    if (truncateTo < Math.max(p.stroke_count - MAX_UNDO_STROKES, p.undo_floor)) return { error: 'below_undo_floor' }
    if (truncateTo < p.stroke_count) {
      const canvas = CANVASES[p.canvas_id as keyof typeof CANVASES]
      const bounds = { w: canvas.w, h: canvas.h }
      const { rows } = await client.query<{ seq: number; data: Buffer }>(
        `select seq, data from painting_strokes where painting_id = $1 order by seq desc`,
        [paintingId],
      )
      let end = p.stroke_count
      let bytes = p.bytes
      for (const b of rows) {
        if (end <= truncateTo) break
        const strokes = decodeStrokes(b.data, bounds)
        const start = end - strokes.length
        const cut = Math.max(start, truncateTo)
        if (cut === start) {
          await client.query(`delete from painting_strokes where painting_id = $1 and seq = $2`, [paintingId, b.seq])
          bytes -= b.data.length
        } else {
          const kept = Buffer.from(encodeStrokes(strokes.slice(0, cut - start), bounds))
          await client.query(`update painting_strokes set data = $3 where painting_id = $1 and seq = $2`, [
            paintingId,
            b.seq,
            kept,
          ])
          bytes += kept.length - b.data.length
        }
        end = start
      }
      await client.query(`update paintings set stroke_count = $2, bytes = $3 where id = $1`, [paintingId, truncateTo, bytes])
    }
    return { seq: await nextSeq(client, paintingId), strokeCount: truncateTo, pots: (await paintState(client, memberId)).pots }
  })
}

/** Scraps an active canvas. A scrapped painting costs no paint. */
export async function scrapePainting(memberId: string, paintingId: string): Promise<FinishResult> {
  if (!uuidOk(paintingId)) return { error: 'not_found' }
  return transaction(async (client) => {
    const p = await lockPainting(client, memberId, paintingId)
    if (!p) return { error: 'not_found' }
    if (p.status !== 'active') return { error: 'not_active' }
    await client.query(`update paintings set status = 'scraped' where id = $1`, [paintingId])
    return { ok: true }
  })
}

/** Distinct pigment ids over the recipes of the wells the painting's stored strokes use (after undo), ascending. */
async function paintingPigments(client: PoolClient, paintingId: string, canvasId: string): Promise<number[]> {
  const canvas = CANVASES[canvasId as keyof typeof CANVASES]
  const { rows } = await client.query<{ data: Buffer; recipes: Record<string, Recipe> }>(
    `select data, recipes from painting_strokes where painting_id = $1 order by seq`,
    [paintingId],
  )
  const ids = new Set<number>()
  for (const b of rows) {
    for (const well of new Set(decodeStrokes(b.data, { w: canvas.w, h: canvas.h }).map((s) => s.well))) {
      for (const [id] of b.recipes[String(well)] ?? []) ids.add(id)
    }
  }
  return [...ids].sort((a, b) => a - b)
}

/** Signs an active painting: status 'active' -> 'appraising'; enqueues appraisal and rendering. Strokes lock. Spends one use of each colour in it. */
export async function signPainting(memberId: string, paintingId: string, title?: string, wall?: WallSpot): Promise<FinishResult> {
  if (!uuidOk(paintingId)) return { error: 'not_found' }
  const t = typeof title === 'string' ? title.trim() : ''
  if (title !== undefined && typeof title !== 'string') return { error: 'bad_title' }
  if ([...t].length > MAX_TITLE) return { error: 'bad_title' }
  return transaction(async (client) => {
    await lockPaintingSlots(client, memberId)
    const room = await lockPaintRoom(client, memberId)
    const p = await lockPainting(client, memberId, paintingId)
    if (!p) return { error: 'not_found' }
    if (p.status !== 'active') return { error: 'not_active' }
    const pigments = await paintingPigments(client, paintingId, p.canvas_id)
    if (pigments.length > 0) {
      // Row locks in pigment order so two signs cannot both spend the last use.
      const { rows } = await client.query<{ pigment_id: number; uses: number }>(
        `select pigment_id, uses from paint_tubes where member_id = $1 and pigment_id = any($2::int[]) order by pigment_id for update`,
        [memberId, pigments],
      )
      const have = new Map(rows.map((r) => [r.pigment_id, r.uses]))
      const out = pigments.filter((id) => (have.get(id) ?? 0) <= 0)
      if (out.length > 0) return { error: 'no_paint', pigments: out }
    }
    const counts = await countEaselUse(client, memberId, room)
    if (counts.portfolio >= PORTFOLIO_CAP && !wall) return { error: 'choose_wall_spot' }
    if (wall) {
      if (!room) return { error: 'bad_wall_spot' }
      const placed = await hangOnWall(client, memberId, room, paintingId, wall)
      if (placed !== 'ok') return { error: placed }
    }
    await client.query(
      `update paintings set status = 'appraising', signed_at = now(), title = coalesce($2, title) where id = $1`,
      [paintingId, t === '' ? null : t],
    )
    if (pigments.length > 0) {
      await client.query(
        `update paint_tubes set uses = uses - 1 where member_id = $1 and pigment_id = any($2::int[])`,
        [memberId, pigments],
      )
    }
    await enqueue('appraise_painting', { paintingId }, undefined, client)
    return { ok: true }
  })
}

export async function placeSignedPainting(memberId: string, paintingId: string, wall: WallSpot | null) {
  if (!uuidOk(paintingId)) return { error: 'not_found' } as const
  return transaction(async (client) => {
    await lockPaintingSlots(client, memberId)
    const room = await lockPaintRoom(client, memberId)
    if (!room) return { error: 'not_found' } as const
    const { rows: [painting] } = await client.query<{ status: string; hidden_at: Date | null }>(
      'select status, hidden_at from paintings where id = $1 and owner_id = $2 for update',
      [paintingId, memberId],
    )
    if (!painting || !['appraising', 'signed'].includes(painting.status)) return { error: 'not_found' } as const
    const hung = hungPaintings(room.draft).has(paintingId)
    const use = await countEaselUse(client, memberId, room)
    if (!wall) {
      if (hung && use.portfolio >= PORTFOLIO_CAP) return { error: 'portfolio_full' } as const
      await takeOffWall(client, room, paintingId)
      return { ok: true } as const
    }
    if (painting.hidden_at) return { error: 'hidden' } as const
    if (!hung && use.active + use.hung >= (await paintState(client, memberId)).easelSlots) {
      return { error: 'no_slot' } as const
    }
    const placed = await hangOnWall(client, memberId, room, paintingId, wall)
    return placed === 'ok' ? { ok: true } as const : { error: placed }
  })
}

/** Transfers a finished painting and pays the seller in one transaction. The ledger doubles as the sale receipt. */
export async function sellPaintingToSothebys(memberId: string, paintingId: unknown, price: unknown) {
  if (!uuidOk(paintingId)) return { error: 'not_found' } as const
  const id = paintingId.toLowerCase()
  const claimKey = `sothebys:${id}`
  return transaction(async (client) => {
    await lockPaintingSlots(client, memberId)
    const { rows: [receipt] } = await client.query<{ amount: number }>(
      'select amount from coin_claims where member_id = $1 and claim_key = $2',
      [memberId, claimKey],
    )
    if (receipt) return { price: receipt.amount }
    if (price !== SOTHEBYS_SALE_PRICE) return { error: 'price_changed' } as const

    await lockWallet(client, memberId)
    const room = await lockPaintRoom(client, memberId)
    const { rows: [painting] } = await client.query<{ render_key: string | null; thumb_key: string | null }>(
      `select render_key, thumb_key from paintings
        where id = $1 and owner_id = $2 and origin = 'member'
          and status in ('appraising', 'signed') and hidden_at is null for update`,
      [id, memberId],
    )
    if (!painting) return { error: 'not_found' } as const
    if (room && (hungPaintings(room.draft).has(id) || hungPaintings(room.published).has(id))) {
      await takeOffWall(client, room, id)
    }
    await client.query("update paintings set status = 'sold', owner_id = null, owner_npc = 'sothebys' where id = $1", [id])
    await client.query(
      "insert into coin_claims (member_id, claim_key, source, amount) values ($1, $2, 'sothebys', $3)",
      [memberId, claimKey, price],
    )
    await client.query('update wallets set balance = balance + $2 where member_id = $1', [memberId, price])
    if (!painting.render_key || !painting.thumb_key) {
      await enqueue('render_painting', { paintingId: id }, undefined, client)
    }
    return { price }
  })
}

export type ImportPracticeError = 'bad_canvas' | 'bad_strokes' | 'batch_too_big' | 'too_many_strokes' | 'too_large' | 'already_imported'
export type PracticeBatch = { data: Uint8Array; recipes: Record<string, Recipe> }

/**
 * Sign-up carry-over: a guest's practice painting becomes one signed, display-only painting (origin 'practice').
 * Once per member. It stores no appraisal, so it can never be listed. No pots or tubes are touched.
 */
export async function importPracticePainting(
  memberId: string,
  canvasId: string,
  batches: PracticeBatch[],
): Promise<{ paintingId: string } | { error: ImportPracticeError }> {
  if (typeof canvasId !== 'string' || !isCanvasId(canvasId)) return { error: 'bad_canvas' }
  if (!Array.isArray(batches) || batches.length === 0 || batches.length > MAX_STROKES) return { error: 'bad_strokes' }
  const canvas = CANVASES[canvasId]
  let strokeCount = 0
  let bytes = 0
  for (const batch of batches) {
    if (!(batch.data instanceof Uint8Array) || batch.data.length === 0) return { error: 'bad_strokes' }
    if (batch.data.length > MAX_BATCH_BYTES) return { error: 'batch_too_big' }
    let strokes: Stroke[]
    try {
      strokes = decodeStrokes(batch.data, { w: canvas.w, h: canvas.h })
    } catch (e) {
      const code = e instanceof Error ? e.message : ''
      return { error: code === 'too_many_strokes' || code === 'too_large' ? code : 'bad_strokes' }
    }
    if (strokes.length === 0 || strokes.length > MAX_BATCH_STROKES) return { error: 'bad_strokes' }
    for (const s of strokes) {
      const recipe = batch.recipes?.[String(s.well)]
      if (!recipe || !validRecipe(recipe)) return { error: 'bad_strokes' }
    }
    strokeCount += strokes.length
    bytes += batch.data.length
  }
  if (strokeCount > MAX_STROKES) return { error: 'too_many_strokes' }
  if (bytes > MAX_BYTES) return { error: 'too_large' }
  return transaction(async (client) => {
    await lockPaintingSlots(client, memberId)
    const had = await client.query(`select 1 from paintings where painter_id = $1 and origin = 'practice'`, [memberId])
    if (had.rows.length > 0) return { error: 'already_imported' } as const
    const made = await client.query<{ id: string }>(
      `insert into paintings (painter_id, owner_id, canvas_id, origin, status, stroke_count, bytes, signed_at)
       values ($1, $1, $2, 'practice', 'signed', $3, $4, now()) returning id`,
      [memberId, canvasId, strokeCount, bytes],
    )
    const id = made.rows[0]!.id
    for (let seq = 0; seq < batches.length; seq++) {
      await client.query(
        `insert into painting_strokes (painting_id, seq, data, recipes) values ($1, $2, $3, $4::jsonb)`,
        [id, seq, Buffer.from(batches[seq]!.data), JSON.stringify(batches[seq]!.recipes)],
      )
    }
    await enqueue('render_painting', { paintingId: id }, undefined, client)
    return { paintingId: id }
  })
}
