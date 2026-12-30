'use client'

import { anchorLabel, annexColumns, annexRoom, doorName, HALL_PLAN, hallPlace, placeHallDoors, planAnchors, type MuseumDoor } from '@tiny/core/rooms'
import { doorArtUrl } from '@/features/rooms/door-art'

const SPOT = 44
const ROOM = 184
const names = ['Gift shop', 'Photo booth', 'Fun Zone', 'Museum café', 'Foyer', 'Great hall',
  'Green gallery', 'Pond bay', 'West bay', 'Blue west bay', 'Blue gallery', 'Blue east bay']

/** Choose a door or a free place along the hall. */
export default function HallPlan({ doors, selected, saving, onPick, onPlace }: {
  doors: MuseumDoor[]
  selected: string | null
  saving: boolean
  onPick: (id: string) => void
  onPlace: (anchor: string) => void
}) {
  const placed = placeHallDoors(doors)
  const anchors = planAnchors(placed)
  const chosen = doors.find((door) => door.id === selected)
  const annex = Array.from({ length: annexColumns(anchors.map((anchor) => ({ anchor }))) }, (_, column) => annexRoom(column))
  const rooms = [...annex.reverse(), ...HALL_PLAN]
  const position = (x: number) => {
    const i = rooms.findIndex(([left, , right]) => x >= left && x <= right)
    const [left, , right] = rooms[i]
    return (i + (x - left) / (right - left)) * ROOM
  }
  return (
    <section className="st-card" style={{ marginBottom: 18 }}>
      <h2>Where doors stand in the hall</h2>
      <p className="st-small st-muted" style={{ marginTop: 0 }}>
        {chosen ? `Choose a free place (+) for “${doorName(chosen)}”, or another door to move that one.` : 'Choose a door, then a free place (+) for it.'}
      </p>
      <div style={{ overflowX: 'auto' }}>
        <div style={{ position: 'relative', width: rooms.length * ROOM, height: 96 }}>
          {rooms.map(([left], i) => (
            <span key={left} className="st-small" style={{
              position: 'absolute', left: i * ROOM, top: 0, width: ROOM - 4, height: 86, textAlign: 'center',
              paddingTop: 6, background: i === annex.length + 6 ? '#d3e6c1' : '#f3e2c0', border: '1px solid #d9bd8a',
            }}>
              {i < annex.length ? `Annex ${annex.length - i}` : names[i - annex.length]}
            </span>
          ))}
          {anchors.map((anchor) => {
            const place = hallPlace(anchor)!
            const door = placed.find((each) => each.anchor === anchor)?.door
            const label = door ? `${doorName(door)}: ${anchorLabel(anchor)}` : `${chosen ? `Move ${doorName(chosen)} to` : 'Free:'} ${anchorLabel(anchor)}`
            return (
              <button
                key={anchor}
                type="button"
                title={label}
                aria-label={label}
                aria-pressed={door ? door.id === selected : undefined}
                disabled={!door && (!chosen || saving)}
                onClick={() => (door ? onPick(door.id) : onPlace(anchor))}
                style={{
                  position: 'absolute', left: position(place.x), top: 32, translate: '-50% 0', width: SPOT, height: SPOT, padding: 2, borderRadius: 8, cursor: 'pointer',
                  border: door ? '2px solid #6d402e' : '2px dashed #6d402e',
                  background: door?.id === selected ? '#ffef83' : '#fffaf0',
                }}
              >
                {door ? <img src={doorArtUrl(door.style)} alt="" draggable={false} style={{ height: '100%', margin: '0 auto', display: 'block' }} /> : '+'}
              </button>
            )
          })}
        </div>
      </div>
      {chosen ? <p className="st-small st-muted">“{doorName(chosen)}” stands at {anchorLabel(placed.find((each) => each.door.id === chosen.id)!.anchor)}.</p> : null}
    </section>
  )
}
