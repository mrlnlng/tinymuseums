import { Fragment, type CSSProperties, type ReactNode } from 'react'
import { anchorSpot, HALL_ENTRANCE, HALL_STAIRS, hallMap, hallSpot } from '@/features/studio/hall-map'

const FLOORS = [[1, 'Ground floor'], [2, 'Upstairs']] as const

/** The hall's two floors, drawn from its plan. `marks` stand at door anchors; `roomHref` makes every room a link. */
export default function HallMap({ doorRooms = 0, artRooms = 0, marks = [], roomHref, compact = false }: {
  doorRooms?: number
  artRooms?: number
  marks?: { anchor: string; node: ReactNode }[]
  roomHref?: (id: string) => string
  compact?: boolean
}) {
  const { rooms, ways } = hallMap(doorRooms, artRooms)
  const named = (id: string) => rooms.find((room) => room.id === id)!
  return (
    <div className={`st-plan${compact ? ' compact' : ''}`}>
      <div className="st-plan-scroll">
        {FLOORS.map(([floor, title]) => {
          const here = rooms.filter((room) => room.floor === floor)
          const first = Math.min(...here.map((room) => room.column))
          const last = Math.max(...here.map((room) => room.column + room.columns))
          // Grid cells to the drawing's own size: `x` from the left, `y` from the front.
          const at = (x: number, y: number): CSSProperties =>
            ({ left: `calc(${x - first} * var(--cell-w))`, bottom: `calc(${y} * var(--cell-h))` })
          return (
            <div key={floor} className="st-plan-floor" role="group" aria-label={title}>
              <h3>{title}</h3>
              <div className="st-plan-grid" style={{ width: `calc(${last - first} * var(--cell-w))` }}>
                {here.map((room) => {
                  const box = {
                    ...at(room.column, room.row), background: room.tint,
                    width: `calc(${room.columns} * var(--cell-w))`, height: `calc(${room.rows} * var(--cell-h))`,
                  }
                  return roomHref
                    ? <a key={room.id} className="st-plan-room" style={box} href={roomHref(room.id)}>{room.name}</a>
                    : <div key={room.id} className="st-plan-room" style={box}>{room.name}</div>
                })}
                {ways.filter((way) => way.from.floor === floor).map((way) => (
                  <span key={`${way.from.id}-${way.to.id}`} className={`st-plan-way${way.side ? ' side' : ''}`} style={at(way.x, way.y)}
                    role="img" aria-label={`Doorway between ${way.from.name} and ${way.to.name}`} />
                ))}
                {HALL_STAIRS.map(({ n, foot, top, end }) => {
                  const up = floor === 1
                  const room = named(up ? foot : top)
                  return (
                    <span key={n} className={`st-plan-stair ${end}`} style={at(room.column + (end === 'right' ? room.columns : 0), stairRow(room))}
                      role="img" aria-label={`Stair ${n} in ${room.name}, ${up ? 'up' : 'down'} to ${named(up ? top : foot).name}`}>
                      <b>{n} {up ? '▲' : '▼'}</b>
                    </span>
                  )
                })}
                {floor === 1 ? (
                  <Fragment>
                    <span className="st-plan-way" style={at(entranceX, 0)} role="img" aria-label="Entrance to the Foyer from outside" />
                    <span className="st-plan-entrance" style={at(entranceX, 0)} aria-hidden="true">↑ Entrance</span>
                  </Fragment>
                ) : null}
                {marks.map(({ anchor, node }) => {
                  const spot = anchorSpot(anchor)
                  const room = here.find((each) => each.id === spot.room)
                  return room ? <span key={anchor} className="st-plan-mark" style={at(room.column + spot.across * room.columns, room.row)}>{node}</span> : null
                })}
              </div>
            </div>
          )
        })}
      </div>
      <ul className="st-plan-key" aria-label="Key">
        <li><span className="st-plan-way" aria-hidden="true" /> walk through a doorway</li>
        {HALL_STAIRS.map(({ n, foot, top }) => <li key={n}><b>{n}</b> stairs: {named(foot).name} · {named(top).name}</li>)}
      </ul>
    </div>
  )
}

const entranceRoom = hallMap().rooms.find((room) => room.id === HALL_ENTRANCE.room)!
const entranceX = entranceRoom.column + hallSpot(HALL_ENTRANCE.x).across * entranceRoom.columns

// The Fun Zone is two rows deep: its stair comes up in the back one, right above the café.
function stairRow(room: { row: number; rows: number }) {
  return room.row + room.rows - 1
}
