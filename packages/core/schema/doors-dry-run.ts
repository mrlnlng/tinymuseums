/* Prints where each stored hall door would stand in the new hall, for the draft and the published copy. Only reads.
   node packages/core/schema/doors-dry-run.ts copy.json     a file holding { "draft": [...], "published": [...] }
   DATABASE_URL=... node packages/core/schema/doors-dry-run.ts */
import { readFile } from 'node:fs/promises'
import { closePool, queryOne } from '../src/infra/db.ts'
import { DEFAULT_DOORS, placeHallDoors, readDoors } from '../src/rooms/doors.ts'

type Row = Record<'draft' | 'published', unknown>

async function stored(): Promise<Row | null> {
  const file = process.argv[2]
  if (file) return JSON.parse(await readFile(file, 'utf8')) as Row
  if (!process.env.DATABASE_URL) throw new Error('Name a JSON file, or set DATABASE_URL.')
  return queryOne<Row>(`select draft, published from museum_doors where id = 1`)
}

try {
  const row = await stored()
  let fallback = [...DEFAULT_DOORS]
  for (const copy of ['published', 'draft'] as const) {
    const raw = row?.[copy] ?? null
    const read = raw === null ? null : readDoors(raw)
    const why = read === null ? 'nothing stored' : read.ok ? null : `refused whole: ${read.reason}`
    const doors = read?.ok ? read.doors : fallback
    if (copy === 'published') fallback = doors
    console.log(`${copy}${why ? ` (${why}; showing the doors used instead)` : ''}`)
    const refused = new Map(read?.ok ? read.refused.map((each) => [each.id, each]) : [])
    const line = (id: string, to: string, x: number, anchor: string) => {
      const no = refused.get(id)
      console.log(`  ${id}  to=${to}  x=${x}  anchor=${anchor}${no ? `  refused ${JSON.stringify(no.anchorId)}: ${no.reason}` : ''}`)
    }
    for (const { door, anchor } of placeHallDoors(doors.filter((door) => door.room === 'hall'))) line(door.id, door.to, door.x, anchor)
    for (const door of doors) if (door.room !== 'hall' && refused.has(door.id)) line(door.id, door.to, door.x, 'none')
  }
} finally {
  await closePool()
}
