import { createHash } from 'node:crypto'
import type { PoolClient } from 'pg'
import { queryOne, transaction } from '../infra/db.ts'
import { anchorDoors, checkDoors, DEFAULT_DOORS, readDoors, withoutAnchors, type MuseumDoor } from '../rooms/doors.ts'

// The studio edits a draft of the doors; visitors walk through the published copy.

export interface DoorsRow {
  draft: unknown
  published: unknown
}

function parsed(raw: unknown, copy: 'draft' | 'published'): MuseumDoor[] | null {
  if (raw === null || raw === undefined) return null
  const read = readDoors(raw)
  if (!read.ok) return null
  if (read.refused.length > 0) console.warn(`${copy} doors: anchors set aside until the next save`, read.refused)
  return read.doors
}

export interface DoorsState {
  draft: MuseumDoor[]
  published: MuseumDoor[]
  unpublished: boolean
  /** Names the stored draft; an editor sends it back, and a save made from any other draft is refused. */
  draftRevision: string
}

const revisionOf = (draft: unknown) => createHash('sha256').update(JSON.stringify(draft ?? null)).digest('hex').slice(0, 16)

/** The doors a stored row stands for. */
export function readDoorsRow(row: DoorsRow | null): DoorsState {
  const published = parsed(row?.published, 'published') ?? [...DEFAULT_DOORS]
  const draft = parsed(row?.draft, 'draft') ?? published
  return {
    draft,
    published,
    // Writing down the anchor a door already stands at changes nothing for visitors.
    unpublished: JSON.stringify(anchorDoors(draft)) !== JSON.stringify(anchorDoors(published)),
    draftRevision: revisionOf(row?.draft),
  }
}

export async function doorsState(): Promise<DoorsState> {
  return readDoorsRow(await queryOne<DoorsRow>(`select draft, published from museum_doors where id = 1`))
}

/** The doors visitors walk through; the museum as built when nothing was published or it cannot be read. */
export async function publishedDoors(): Promise<MuseumDoor[]> {
  try {
    return (await doorsState()).published
  } catch (error) {
    console.error('published doors', error)
    return [...DEFAULT_DOORS]
  }
}

/** What an editor says about its save: nothing from the old editor, which does not know about anchors. */
export interface DoorsEdit {
  doorFormat?: unknown
  draftRevision?: unknown
}

/** The draft a save makes of the stored row, or why it is refused. */
export function nextDraft(row: DoorsRow | null, doors: unknown, edit: DoorsEdit): { ok: true; doors: MuseumDoor[] } | { ok: false; reason: string } {
  if (edit.doorFormat === 2) {
    if (edit.draftRevision !== revisionOf(row?.draft)) return { ok: false, reason: 'stale' }
    return checkDoors(doors)
  }
  if (edit.doorFormat !== undefined) return { ok: false, reason: 'unknown_format' }
  const check = checkDoors(withoutAnchors(doors))
  if (!check.ok) return check
  // Anchored first: doors saved before there were anchors keep the places the hall shows them at.
  const stored = new Map(anchorDoors(readDoorsRow(row).draft).map((door) => [door.id, door]))
  return checkDoors(check.doors.map((door) => {
    const was = stored.get(door.id)
    return was?.anchorId && was.room === door.room && was.to === door.to ? { ...door, anchorId: was.anchorId } : door
  }))
}

/** The one row, held until the transaction ends, so two saves cannot interleave. */
async function lockedRow(client: PoolClient): Promise<DoorsRow> {
  await client.query(`insert into museum_doors (id) values (1) on conflict (id) do nothing`)
  const { rows } = await client.query<DoorsRow>(`select draft, published from museum_doors where id = 1 for update`)
  return rows[0]
}

export type DoorsSave = { ok: true; draftRevision: string } | { ok: false; reason: string }

export async function saveDoorsDraft(doors: unknown, edit: DoorsEdit = {}): Promise<DoorsSave> {
  return transaction(async (client) => {
    const next = nextDraft(await lockedRow(client), doors, edit)
    if (!next.ok) return next
    const { rows } = await client.query<DoorsRow>(
      `update museum_doors set draft = $1::jsonb, updated_at = now() where id = 1 returning draft`,
      [JSON.stringify(next.doors)],
    )
    return { ok: true, draftRevision: revisionOf(rows[0].draft) }
  })
}

/** Makes the draft the published copy; returns the draft's revision. */
export async function publishDoors(): Promise<string> {
  return transaction(async (client) => {
    const { draft } = readDoorsRow(await lockedRow(client))
    const { rows } = await client.query<DoorsRow>(
      `update museum_doors set draft = $1::jsonb, published = $1::jsonb, updated_at = now() where id = 1 returning draft`,
      [JSON.stringify(draft)],
    )
    return revisionOf(rows[0].draft)
  })
}

/** Goes back to the published copy; returns the draft's revision. */
export async function discardDoors(): Promise<string> {
  const row = await queryOne<DoorsRow>(`update museum_doors set draft = published, updated_at = now() where id = 1 returning draft`)
  return revisionOf(row?.draft)
}
