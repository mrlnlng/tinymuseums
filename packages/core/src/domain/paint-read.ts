import { SHOW_ART_TO_VISITORS } from '../rooms/placements.ts'
import { query, queryOne } from '../infra/db.ts'
import type { Recipe } from '../paint/pots.ts'

export interface PaintingSummary {
  id: string
  canvasId: string
  status: string
  title: string | null
  strokeCount: number
  renderKey: string | null
  thumbKey: string | null
  createdAt: string
  signedAt: string | null
}

export type PaintingDetail = PaintingSummary & { undoFloor: number; bytes: number }
export interface StrokeBatch {
  seq: number
  data: Uint8Array
  recipes: Record<string, Recipe>
}
export type PaintingStrokesView = { painting: PaintingDetail; batches: StrokeBatch[] } | { error: 'not_found' }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

interface Row {
  id: string
  canvas_id: string
  status: string
  title: string | null
  stroke_count: number
  render_key: string | null
  thumb_key: string | null
  created_at: Date
  signed_at: Date | null
  undo_floor?: number
  bytes?: number
}

const COLUMNS = `id, canvas_id, status, title, stroke_count, render_key, thumb_key, created_at, signed_at`

function summary(r: Row): PaintingSummary {
  return {
    id: r.id,
    canvasId: r.canvas_id,
    status: r.status,
    title: r.title,
    strokeCount: r.stroke_count,
    renderKey: r.render_key,
    thumbKey: r.thumb_key,
    createdAt: r.created_at.toISOString(),
    signedAt: r.signed_at ? r.signed_at.toISOString() : null,
  }
}

/** Active paintings the member is painting, and the portfolio they own (the set createPainting counts toward the cap). */
export async function listPaintings(memberId: string): Promise<{ active: PaintingSummary[]; portfolio: PaintingSummary[] }> {
  const active = await query<Row>(
    `select ${COLUMNS} from paintings where status = 'active' and painter_id = $1 order by created_at desc, id desc`,
    [memberId],
  )
  const portfolio = await query<Row>(
    `select ${COLUMNS} from paintings where status in ('appraising', 'signed') and owner_id = $1
      order by created_at desc, id desc`,
    [memberId],
  )
  return { active: active.map(summary), portfolio: portfolio.map(summary) }
}

/** Finished paintings remain eligible while their preview is rendering, including paintings hung at home. */
export async function paintingsForSothebys(memberId: string) {
  return query<{ id: string; title: string | null }>(
    `select id, title from paintings
      where owner_id = $1 and origin = 'member' and status in ('appraising', 'signed') and hidden_at is null
      order by signed_at desc nulls last, id desc`,
    [memberId],
  )
}

/** The painting's stroke batches in order, with recipe snapshots, for resuming. Painter or owner only. */
export async function getPaintingStrokes(memberId: string, paintingId: string): Promise<PaintingStrokesView> {
  if (typeof paintingId !== 'string' || !UUID.test(paintingId)) return { error: 'not_found' }
  const row = await queryOne<Row>(
    `select ${COLUMNS}, undo_floor, bytes from paintings where id = $1 and (painter_id = $2 or owner_id = $2)`,
    [paintingId, memberId],
  )
  if (!row) return { error: 'not_found' }
  const batches = await query<{ seq: number; data: Buffer; recipes: Record<string, Recipe> }>(
    `select seq, data, recipes from painting_strokes where painting_id = $1 order by seq`,
    [paintingId],
  )
  return {
    painting: { ...summary(row), undoFloor: row.undo_floor!, bytes: row.bytes! },
    batches: batches.map((b) => ({ seq: b.seq, data: new Uint8Array(b.data), recipes: b.recipes })),
  }
}

export async function artworkImageKey(id: string, memberId: string | null, thumb: boolean): Promise<string | null> {
  if (!UUID.test(id)) return null
  const row = await queryOne<{ key: string | null }>(
    `select case when $3::boolean then p.thumb_key else p.render_key end as key
       from paintings p
      where p.id = $1 and ((p.status in ('signed', 'appraising')
        and (p.owner_id = $2 or ($4::boolean and p.status = 'signed' and p.hidden_at is null
          and exists (select 1 from rooms r where r.owner_member_id = p.owner_id and r.visibility = 'open'
            and r.published @> jsonb_build_array(jsonb_build_object('kind', 'painting', 'ref', 'art:' || p.id))))))
        or (p.status = 'sold' and p.owner_npc = 'sothebys' and p.hidden_at is null
          and exists (select 1 from coin_claims c where c.member_id = $2 and c.claim_key = 'sothebys:' || p.id)))`,
    [id, memberId, thumb, SHOW_ART_TO_VISITORS],
  )
  return row?.key ?? null
}
