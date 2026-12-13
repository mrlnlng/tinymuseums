import type { PoolClient } from 'pg'
import { isArtRef, parsePlacements, type Placement } from '../rooms/placements.ts'
import { classOf, rectOf } from '../rooms/layout.ts'
import { roomSizeFor, sizedTheme } from '../rooms/sizes.ts'
import { THEMES } from '../rooms/themes.ts'

export interface WallSpot { x: number; y: number }

export const PAINTING_WIDTH = 1.2
export const PAINTING_HEIGHT = PAINTING_WIDTH * 0.75

interface PaintRoom {
  slug: string
  draft: Placement[]
  published: Placement[]
}

export async function lockPaintRoom(client: PoolClient, memberId: string): Promise<PaintRoom | null> {
  const { rows: [room] } = await client.query<{ slug: string; draft: unknown; published: unknown }>(
    "select slug, draft, published from rooms where kind = 'personal' and owner_member_id = $1 for update",
    [memberId],
  )
  if (!room) return null
  return { slug: room.slug, draft: parsePlacements(room.draft) ?? [], published: parsePlacements(room.published) ?? [] }
}

export function hungPaintings(placements: readonly Placement[]): Set<string> {
  return new Set(placements.flatMap((p) => p.kind === 'painting' && isArtRef(p.ref) ? [p.ref.slice(4)] : []))
}

export async function countEaselUse(client: PoolClient, memberId: string, room: PaintRoom | null) {
  const hung = hungPaintings(room?.draft ?? [])
  const { rows: [counts] } = await client.query<{ active: number; portfolio: number }>(
    `select count(*) filter (where status = 'active' and painter_id = $1)::int as active,
            count(*) filter (where status in ('signed', 'appraising') and owner_id = $1
                               and id::text <> all($2::text[]))::int as portfolio
       from paintings where painter_id = $1 or owner_id = $1`,
    [memberId, [...hung]],
  )
  return { active: counts!.active, portfolio: counts!.portfolio, hung: hung.size }
}

/** Add only this painting to both arrangements, keeping the rest of the owner's edits private. */
export async function hangOnWall(client: PoolClient, memberId: string, room: PaintRoom, paintingId: string, spot: WallSpot) {
  const { rows } = await client.query<{ item_id: string }>(
    "select item_id from wallet_items where member_id = $1 and item_id like 'room:%'", [memberId],
  )
  const width = roomSizeFor(rows.map((r) => r.item_id)).width
  const theme = sizedTheme(THEMES.cozy, width)
  const wall = theme.zones.wall!
  const { x, y } = spot
  if (!Number.isFinite(x) || !Number.isFinite(y) || x - PAINTING_WIDTH / 2 < wall.minX
    || x + PAINTING_WIDTH / 2 > wall.maxX || y < wall.minY! || y + PAINTING_HEIGHT > wall.maxY!) {
    return 'bad_wall_spot' as const
  }
  const ref = `art:${paintingId}`
  const overlaps = (p: Placement) => p.kind === 'painting' && p.ref !== ref && isArtRef(p.ref)
    && Math.abs(p.x - x) < PAINTING_WIDTH && Math.abs((p.y ?? 2) - y) < PAINTING_HEIGHT
  // Anything drawn over the spot blocks it: wall pieces, and tall floor pieces like a dresser that would hide the painting.
  const covers = (list: Placement[]) => (p: Placement) => {
    if (p.kind === 'painting' || classOf(theme, p, list) === 'rug') return false
    const r = rectOf(theme, list, p)
    return !!r && r.minX < x + PAINTING_WIDTH / 2 && r.maxX > x - PAINTING_WIDTH / 2
      && r.minY < y + PAINTING_HEIGHT && r.maxY > y
  }
  if (room.draft.some(overlaps) || room.published.some(overlaps)
    || room.draft.some(covers(room.draft)) || room.published.some(covers(room.published))) return 'wall_busy' as const
  const placement: Placement = { id: `art-${paintingId}`, kind: 'painting', ref, zone: 'wall', x, y }
  const add = (list: Placement[]) => [...list.filter((p) => p.ref !== ref), placement]
  await client.query(
    `update rooms set draft = $2::jsonb, published = $3::jsonb, draft_version = draft_version + 1,
                      updated_at = now(), published_at = now() where slug = $1`,
    [room.slug, JSON.stringify(add(room.draft)), JSON.stringify(add(room.published))],
  )
  return 'ok' as const
}

export async function takeOffWall(client: PoolClient, room: PaintRoom, paintingId: string): Promise<void> {
  const ref = `art:${paintingId}`
  const remove = (list: Placement[]) => list.filter((p) => p.ref !== ref)
  await client.query(
    `update rooms set draft = $2::jsonb, published = $3::jsonb, draft_version = draft_version + 1,
                      updated_at = now(), published_at = now() where slug = $1`,
    [room.slug, JSON.stringify(remove(room.draft)), JSON.stringify(remove(room.published))],
  )
}
