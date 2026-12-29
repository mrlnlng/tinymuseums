'use client'

import { anchorLabel, annexColumns, annexRoom, doorName, HALL_PLAN, hallPlace, placeHallDoors, planAnchors, type MuseumDoor } from '@tiny/core/rooms'
import { doorArtUrl } from '@/features/rooms/door-art'

/** Pixels per unit across and down; the annex places are 4 units apart, wide enough here to tap. */
const ACROSS = 9
const DOWN = 6
const SPOT = 34
const BOTTOM = 60

/** The hall from above: choose a door, then a free place for it. */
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
  const left = annex[annex.length - 1][0] - 1
  const right = Math.max(...HALL_PLAN.map((room) => room[2])) + 1
  const at = (x: number, y: number) => ({ left: (x - left) * ACROSS, top: y * DOWN })
  return (
    <section className="st-card" style={{ marginBottom: 18 }}>
      <h2>Where doors stand in the hall</h2>
      <p className="st-small st-muted" style={{ marginTop: 0 }}>
        {chosen ? `Choose a free place (+) for “${doorName(chosen)}”, or another door to move that one.` : 'Choose a door, then a free place (+) for it.'}
      </p>
      <div style={{ overflowX: 'auto' }}>
        <div style={{ position: 'relative', width: (right - left) * ACROSS, height: BOTTOM * DOWN + 20 }}>
          {[...annex, ...HALL_PLAN].map(([l, t, r, b]) => (
            <span
              key={`${l},${t}`}
              aria-hidden="true"
              style={{ position: 'absolute', ...at(l, t), width: (r - l) * ACROSS, height: (b - t) * DOWN, background: '#f3e2c0', border: `1px ${l < 0 && r < 0 ? 'dashed' : 'solid'} #d9bd8a` }}
            />
          ))}
          <span className="st-small st-muted" aria-hidden="true" style={{ position: 'absolute', ...at(26, 59), translate: '-50% 0' }}>Entrance</span>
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
                  position: 'absolute', ...at(place.x, place.wall), translate: '-50% 0', width: SPOT, height: SPOT, padding: 2, borderRadius: 8, cursor: 'pointer',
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
