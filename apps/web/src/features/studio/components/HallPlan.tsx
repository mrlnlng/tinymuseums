'use client'

import { anchorLabel, annexColumns, doorName, placeHallDoors, planAnchors, type MuseumDoor } from '@tiny/core/rooms'
import { doorArtUrl } from '@/features/rooms/door-art'
import HallMap from './HallMap'

/** Choose a door or a free place in the hall. */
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
  const marks = anchors.map((anchor) => {
    const door = placed.find((each) => each.anchor === anchor)?.door
    const label = door ? `${doorName(door)}: ${anchorLabel(anchor)}` : `${chosen ? `Move ${doorName(chosen)} to` : 'Free:'} ${anchorLabel(anchor)}`
    return {
      anchor,
      node: (
        <button
          type="button"
          className={`st-plan-door${door ? '' : ' free'}`}
          title={label}
          aria-label={label}
          aria-pressed={door ? door.id === selected : undefined}
          disabled={!door && (!chosen || saving)}
          onClick={() => (door ? onPick(door.id) : onPlace(anchor))}
        >
          {door ? <img src={doorArtUrl(door.style)} alt="" draggable={false} /> : '+'}
        </button>
      ),
    }
  })
  return (
    <section className="st-card" style={{ marginBottom: 18 }}>
      <h2>Where doors stand in the hall</h2>
      <p className="st-small st-muted" style={{ marginTop: 0 }}>
        {chosen ? `Choose a free place (+) for “${doorName(chosen)}”, or another door to move that one.` : 'Choose a door, then a free place (+) for it.'}
      </p>
      <HallMap doorRooms={annexColumns(anchors.map((anchor) => ({ anchor })))} marks={marks} />
      {chosen ? <p className="st-small st-muted">“{doorName(chosen)}” stands at {anchorLabel(placed.find((each) => each.door.id === chosen.id)!.anchor)}.</p> : null}
    </section>
  )
}
