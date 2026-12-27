import { query } from '../infra/db.ts'
import { displayName, type NameRow } from './pond-boards.ts'

/** The games with a top 10 here. The pond and The Odyssey Dash keep their own. */
export const BOARD_GAMES = ['colorrecall', 'sketch', 'rps'] as const
export type BoardGame = (typeof BOARD_GAMES)[number]
/** The games whose page sends a score; rock, paper, scissors wins are already in the wallet's claims. */
export type ScoredGame = Exclude<BoardGame, 'rps'>

export interface MinigameBoardRow {
  rank: number
  name: string
  points: number
}

export interface MinigameBoard {
  rows: MinigameBoardRow[]
  me: MinigameBoardRow | null
}

const TOP = 10
const MAX_POINTS = 1000
const MAX_RUN_SECONDS = 86_400
// The games score on the device, so this only turns away streaks they could not produce. A Color Recall round shows its
// colour, masks it and rests for at least 1.55 seconds (apps/visitor-defold/lua/colorgame.lua); a Sketch Guess round
// needs two taps and a picture.
const SECONDS_PER_POINT: Record<ScoredGame, number> = { colorrecall: 1.5, sketch: 0.5 }

export function isBoardGame(value: unknown): value is BoardGame {
  return typeof value === 'string' && (BOARD_GAMES as readonly string[]).includes(value)
}

export function isScoredGame(value: unknown): value is ScoredGame {
  return isBoardGame(value) && value !== 'rps'
}

/** The points of a finished streak the game could have produced, or null. */
export function minigameRunOf(game: ScoredGame, body: unknown): number | null {
  if (typeof body !== 'object' || body === null) return null
  const { points, seconds } = body as { points?: unknown; seconds?: unknown }
  if (typeof points !== 'number' || typeof seconds !== 'number') return null
  if (!Number.isInteger(points) || !Number.isInteger(seconds)) return null
  if (points < 1 || points > MAX_POINTS || seconds < 0 || seconds > MAX_RUN_SECONDS) return null
  // The page sends whole seconds, rounded down.
  if (points * SECONDS_PER_POINT[game] > seconds + 1) return null
  return points
}

type ScoreRow = NameRow & { points: number; rank: number }

const toRow = (row: ScoreRow): MinigameBoardRow => ({ rank: row.rank, name: displayName(row), points: row.points })

// $1 is the game. Each paid win is one claim, signed by the room, so the wins need no table of their own.
const scores = (game: BoardGame) =>
  game === 'rps'
    ? `select member_id, count(*)::int as points, max(at) as at from coin_claims where source = $1 group by member_id`
    : `select member_id, points, at from minigame_scores where game = $1`

const ranked = (game: BoardGame) =>
  `with ranked as (
     select member_id, points, at, rank() over (order by points desc)::int as rank,
            row_number() over (order by points desc, at, member_id) as place
       from (${scores(game)}) s)`

/** Keeps the streak when it beats the member's best. */
export async function saveMinigameRun(memberId: string, game: ScoredGame, points: number): Promise<{ best: number; rank: number }> {
  await query(
    `insert into minigame_scores (member_id, game, points) values ($1, $2, $3)
     on conflict (member_id, game) do update set points = excluded.points, at = now()
      where excluded.points > minigame_scores.points`,
    [memberId, game, points],
  )
  const [row] = await query<{ best: number; rank: number }>(
    `${ranked(game)} select points as best, rank from ranked where member_id = $2`,
    [game, memberId],
  )
  return { best: row!.best, rank: row!.rank }
}

/** The ten best players, and the member's own place. Equal points share a rank; who got there first is listed first. */
export async function getMinigameBoard(game: BoardGame, memberId: string | null): Promise<MinigameBoard> {
  const rows = await query<ScoreRow>(
    `${ranked(game)}
     select r.member_id, r.points, r.rank, m.display_name, m.name_seed
       from ranked r join members m on m.id = r.member_id
      where r.place <= ${TOP} or r.member_id = $2::uuid
      order by r.place`,
    [game, memberId],
  )
  const mine = rows.find((row) => row.member_id === memberId)
  return { rows: rows.slice(0, TOP).map(toRow), me: mine ? toRow(mine) : null }
}
