import { HALL_PLAN, hallPlace } from '@tiny/core/rooms'

/**
 * The hall's floor plan as the Studio draws it: rooms on a grid, columns from the left and rows from the front. The game's
 * own plan is apps/visitor-defold/lua/hall_plan_data.lua; hall-map.test.ts fails when this one differs from it.
 */
export interface HallMapRoom {
  id: string
  name: string
  floor: 1 | 2
  column: number
  row: number
  columns: number
  rows: number
  tint: string
}

const PITCH = 4000

const room = (id: string, name: string, floor: 1 | 2, [column, row]: [number, number], tint: string, [columns, rows] = [1, 1]): HallMapRoom =>
  ({ id, name, floor, column, row, columns, rows, tint })

// In the order of the shared world, which saved doors go by.
const ROOMS = [
  room('foyer', 'Foyer', 1, [0, 0], '#fbd9cb'),
  room('great', 'Great hall', 1, [1, 0], '#c4e2b1'),
  room('green', 'Green gallery', 1, [1, 1], '#d7e6bf', [2, 1]),
  room('pond', 'Pond bay', 1, [1, 2], '#cbe6e2', [2, 1]),
  room('westbay', 'West bay', 2, [1, 1], '#cddef4'),
  room('bluewest', 'Blue west bay', 2, [1, 2], '#cddef4'),
  room('blue', 'Blue gallery', 2, [2, 2], '#cddef4'),
  room('blueeast', 'Blue east bay', 2, [2, 1], '#cddef4'),
  room('cafe', 'Museum café', 1, [0, 1], '#fbd9cb'),
  room('fun', 'Fun Zone', 2, [0, 0], '#fbd9cb', [1, 2]),
  room('party', 'Photo booth', 2, [0, 2], '#fbd9cb'),
  room('gift', 'Gift shop', 1, [0, 2], '#fbd9cb'),
]
const BALCONY = room('balcony', 'Great hall balcony', 2, [1, 0], '#fdf1dc')

const WAYS: [string, string][] = [
  // Front room, back room.
  ['foyer', 'cafe'], ['cafe', 'gift'], ['great', 'green'], ['green', 'pond'], ['fun', 'party'], ['balcony', 'westbay'], ['westbay', 'bluewest'], ['blueeast', 'blue'],
  // Left room, right room.
  ['foyer', 'great'], ['cafe', 'green'], ['fun', 'balcony'], ['westbay', 'blueeast'], ['bluewest', 'blue'],
]

export const HALL_STAIRS = [
  { n: 1, foot: 'great', top: 'balcony', end: 'right' },
  { n: 2, foot: 'cafe', top: 'fun', end: 'left' },
  { n: 3, foot: 'pond', top: 'blue', end: 'right' },
] as const

/** Where the front door is, along the Foyer's front wall. */
export const HALL_ENTRANCE = { room: 'foyer', x: 1620 }

export interface HallMapWay {
  from: HallMapRoom
  to: HallMapRoom
  /** The middle of the wall the two rooms share, in grid cells. */
  x: number
  y: number
  /** In a wall between a left and a right room, rather than a front and a back one. */
  side: boolean
}

/** Every room and doorway, with the rooms that `doorRooms` columns of extra doors and `artRooms` of extra paintings open. */
export function hallMap(doorRooms = 0, artRooms = 0): { rooms: HallMapRoom[]; ways: HallMapWay[] } {
  const extra = (count: number, id: string, name: string, column: (n: number) => number, tint: string) =>
    Array.from({ length: count }, (_, n) => room(`${id}-${n}`, n ? `${name} ${n + 1}` : name, 1, [column(n), 2], tint))
  const doors = extra(doorRooms, 'doors', 'Doors', (n) => -1 - n, '#eadcc9')
  const art = extra(artRooms, 'annex', 'New gallery', (n) => 3 + n, '#cbe6e2')
  const rooms = [...ROOMS, BALCONY, ...doors, ...art]
  const pairs = [
    ...WAYS,
    ...doors.map((each, n) => [each.id, n ? `doors-${n - 1}` : 'gift']),
    ...art.map((each, n) => [n ? `annex-${n - 1}` : 'pond', each.id]),
  ]
  const ways = pairs.map(([a, b]) => {
    const from = rooms.find((each) => each.id === a)!
    const to = rooms.find((each) => each.id === b)!
    const x0 = Math.max(from.column, to.column)
    const x1 = Math.min(from.column + from.columns, to.column + to.columns)
    const y0 = Math.max(from.row, to.row)
    const y1 = Math.min(from.row + from.rows, to.row + to.rows)
    return { from, to, x: (x0 + x1) / 2, y: (y0 + y1) / 2, side: x0 === x1 }
  })
  return { rooms, ways }
}

/** How many extra rooms this many hanging paintings open. */
export function artRooms(paintings: number): number {
  return Math.max(0, Math.ceil((paintings - 26) / 4))
}

/** The room at a place along the shared world, and how far across it the place is (0 to 1). */
export function hallSpot(x: number): { room: string; across: number } {
  const index = Math.floor(x / PITCH)
  const left = index * PITCH
  const width = HALL_PLAN.find((rect) => rect[0] === left)?.[2] ?? left + 1700
  return { room: ROOMS[index]?.id ?? `doors-${index - ROOMS.length}`, across: (x - left) / (width - left) }
}

/** The same for a door's anchor. */
export function anchorSpot(anchor: string) {
  return hallSpot(hallPlace(anchor)!.x)
}
