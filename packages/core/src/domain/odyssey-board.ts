import { query, queryOne } from '../infra/db.ts'
import { displayName, type NameRow } from './pond-boards.ts'

export interface OdysseyBoardRow {
  rank: number
  name: string
  points: number
  seconds: number
}

export interface OdysseyBoard {
  rows: OdysseyBoardRow[]
  me: OdysseyBoardRow | null
}

const TOP = 10
const MAX_RUN_SECONDS = 7200
// The game scores on the device, so this only turns away runs it could not produce. A pickup averages about 22 points,
// chains and close calls add to it, and all of it triples at most (apps/visitor-defold/lua/odyssey_tuning.lua): a perfect
// run stays well under this rate, and the head start leaves room for an early chest.
const MAX_POINTS_PER_SECOND = 300
const HEAD_START_POINTS = 500

/** A finished run the game could have produced, or null. */
export function odysseyRunOf(body: unknown): { points: number; seconds: number } | null {
  if (typeof body !== 'object' || body === null) return null
  const { points, seconds } = body as { points?: unknown; seconds?: unknown }
  if (typeof points !== 'number' || typeof seconds !== 'number') return null
  if (!Number.isInteger(points) || !Number.isInteger(seconds)) return null
  if (points < 1 || seconds < 1 || seconds > MAX_RUN_SECONDS) return null
  if (points > HEAD_START_POINTS + seconds * MAX_POINTS_PER_SECOND) return null
  return { points, seconds }
}

/** Keeps the run when it beats the member's best. */
export async function saveOdysseyRun(memberId: string, run: { points: number; seconds: number }): Promise<{ best: number; rank: number }> {
  await query(
    `insert into odyssey_scores (member_id, points, seconds) values ($1, $2, $3)
     on conflict (member_id) do update set points = excluded.points, seconds = excluded.seconds, at = now()
      where excluded.points > odyssey_scores.points`,
    [memberId, run.points, run.seconds],
  )
  const row = await queryOne<{ best: number; rank: number }>(
    `select s.points as best,
            (select count(*) + 1 from odyssey_scores o where o.points > s.points)::int as rank
       from odyssey_scores s where s.member_id = $1`,
    [memberId],
  )
  return { best: row!.best, rank: row!.rank }
}

type ScoreRow = NameRow & { points: number; seconds: number; rank: number }

const toRow = (row: ScoreRow): OdysseyBoardRow => ({
  rank: row.rank, name: displayName(row), points: row.points, seconds: row.seconds,
})

/** The ten best sailors, and the member's own place. Equal points share a rank; who got there first is listed first. */
export async function getOdysseyBoard(memberId: string | null): Promise<OdysseyBoard> {
  const select = `select s.member_id, s.points, s.seconds, m.display_name, m.name_seed,
      (select count(*) + 1 from odyssey_scores o where o.points > s.points)::int as rank
    from odyssey_scores s join members m on m.id = s.member_id`
  const [top, mine] = await Promise.all([
    query<ScoreRow>(`${select} order by s.points desc, s.at, s.member_id limit ${TOP}`),
    memberId === null ? null : queryOne<ScoreRow>(`${select} where s.member_id = $1`, [memberId]),
  ])
  return { rows: top.map(toRow), me: mine ? toRow(mine) : null }
}
