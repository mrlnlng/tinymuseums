import Link from 'next/link'
import { anchorLabel, annexColumns, doorName, placeHallDoors } from '@tiny/core/rooms'
import Message from '@/shared/components/Message'
import Frame, { AtelierFrame } from '@/features/studio/components/Frame'
import HallMap from '@/features/studio/components/HallMap'
import { doorsService } from '@/features/studio/doors-service-instance'
import { artRooms } from '@/features/studio/hall-map'
import { doorArtUrl } from '@/features/rooms/door-art'
import { requireArtist } from '@/shared/lib/session'
import { publishAction, publishAllAction } from '@/features/studio/actions'
import { studioService } from '@/features/studio/studio-service-instance'

export const dynamic = 'force-dynamic'

export default async function StudioHome({ searchParams }: { searchParams: Promise<{ m?: string; k?: string }> }) {
  const { m, k } = await searchParams
  const artist = await requireArtist()
  const [overview, { published, paintings }] = await Promise.all([studioService.overview(artist), doorsService.state()])
  const { counts, waiting, links, needsLook } = overview
  const hall = overview.rooms.find((room) => room.id === 'hall')
  const atelier = overview.rooms.find((room) => room.id === 'atelier')
  const pond = overview.rooms.find((room) => room.id === 'pond')
  // As visitors find it now: the published doors, and the rooms they and the paintings open.
  const placed = placeHallDoors(published.filter((door) => door.room === 'hall'))
  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

  return (
    <>
      <div className="st-top">
        <div>
          <h1>Your museum</h1>
          <p>
            {waiting.total > 0
              ? `${plural(waiting.total, 'place')} with changes waiting. Visitors see the museum as it was until you publish.`
              : 'Everything you have changed is live.'}
          </p>
        </div>
        <div className="st-actions">
          <Link className="st-btn" href={links.upload}>+ Upload painting</Link>
          <form action={publishAllAction}>
            <button className="st-btn primary" type="submit" disabled={waiting.total === 0}>
              Publish all {waiting.total > 0 ? <span className="st-count">{waiting.total}</span> : null}
            </button>
          </form>
        </div>
      </div>

      <Message m={m} k={k} />

      {overview.hidden ? (
        <section className="st-card">
          <div className="st-card-head">
            <div>
              <h2>Your paintings are hidden</h2>
              <p className="st-muted st-small">Until your wall is hanging, visitors do not see your paintings in the hall.</p>
            </div>
            <form action={publishAction}><button className="st-btn primary" type="submit">Hang my wall</button></form>
          </div>
        </section>
      ) : null}

      <div className="st-stats">
        <div className="st-stat"><div className="st-small st-muted">Paintings</div><div className="st-n">{counts.paintings}</div><div className="st-small st-muted">{counts.hanging} hanging · {counts.storage} in storage</div></div>
        <div className="st-stat"><div className="st-small st-muted">Empty frames</div><div className="st-n">{counts.emptyFrames}</div><div className="st-small st-muted">{counts.emptyFrames ? [...new Set(needsLook.emptyFrames.map((frame) => frame.locationLabel))].join(', ') : 'every frame is filled'}</div></div>
        <div className="st-stat"><div className="st-small st-muted">Missing details</div><div className={`st-n${counts.missingDetails ? ' bad' : ''}`}>{counts.missingDetails}</div><div className="st-small st-muted">no shop link or description</div></div>
        <div className="st-stat"><div className="st-small st-muted">Wall views</div><div className="st-n">{counts.wallViews}</div><div className="st-small st-muted"><Link href={links.analytics}>See who came by</Link></div></div>
      </div>

      <section className="st-card">
        <div className="st-card-head">
          <h2>The museum</h2>
          <span className="st-small st-muted">Open a room to hang paintings or move its doors</span>
        </div>
        <div className="st-map">
          <Link className="st-room hall" href={hall?.href ?? links.hang}>
            <span className="st-room-name">The hall</span>
            <span className="st-inside">
              {(hall?.preview ?? []).map((work) => (
                <Frame key={work.id} imageUrl={work.imageUrl} aspect={work.aspect} height={72} title={work.title} />
              ))}
              {hall && hall.paintings === 0 ? <span className="st-small">Nothing hanging yet</span> : null}
            </span>
            <span className="st-foot"><span>{plural(hall?.paintings ?? 0, 'painting')} · {plural(hall?.doors ?? 0, 'door')}</span>{hall?.unpublished ? <span className="st-tag new">changes</span> : null}</span>
          </Link>
          <span className="st-link-door" aria-hidden="true"><span /></span>
          <Link className="st-room atelier" href={atelier?.href ?? links.hang}>
            <span className="st-room-name">The fashion area</span>
            <span className="st-inside">
              {(atelier?.preview ?? []).map((work) => (
                <AtelierFrame key={work.spotId} imageUrl={work.imageUrl} side={(work.spotId ?? '').endsWith('left') ? 'left' : 'right'} height={78} title={work.title} />
              ))}
            </span>
            <span className="st-foot"><span>{plural(atelier?.frames ?? 0, 'frame')} · {plural(atelier?.doors ?? 0, 'door')}</span>{atelier?.unpublished ? <span className="st-tag new">changes</span> : atelier && atelier.emptyFrames > 0 ? <span className="st-tag warn">empty frame</span> : null}</span>
          </Link>
          <span className="st-link-door" aria-hidden="true"><span /></span>
          <Link className="st-room pond" href={pond?.href ?? links.doors}>
            <span className="st-room-name">The pond</span>
            <span className="st-inside"><img src="/assets/pond/bridge.png" alt="" style={{ maxWidth: '80%', maxHeight: 90 }} /></span>
            <span className="st-foot"><span>No frames · {plural(pond?.doors ?? 0, 'door')}</span></span>
          </Link>
        </div>
      </section>

      <section className="st-card">
        <div className="st-card-head">
          <h2>The hall, floor by floor</h2>
          <Link href={links.doors}>Move its doors</Link>
        </div>
        <p className="st-small st-muted" style={{ marginTop: 0 }}>Choose a room to visit it in the museum. Doors stand where visitors find them now.</p>
        <HallMap
          compact
          doorRooms={annexColumns(placed)}
          artRooms={artRooms(paintings.length)}
          roomHref={(id) => `/museum?hallRoom=${id}`}
          marks={placed.map(({ door, anchor }) => ({
            anchor,
            node: <img src={doorArtUrl(door.style)} alt={`${doorName(door)}: ${anchorLabel(anchor)}`} />,
          }))}
        />
      </section>

      <div className="st-two">
        <section className="st-card">
          <h2>Waiting to go live</h2>
          {waiting.total === 0 ? <p className="st-muted">Nothing waiting.</p> : (
            <ul className="st-list">
              {waiting.locations.map((location) => (
                <li key={location.id}>
                  <span className="st-tag new">{location.label}</span>
                  <span className="st-grow">Paintings moved, added or taken down</span>
                  <Link href={location.href}>Review</Link>
                </li>
              ))}
              {waiting.doors ? (
                <li>
                  <span className="st-tag new">Doors</span>
                  <span className="st-grow">Doors moved, added or removed</span>
                  <Link href={links.doors}>Review</Link>
                </li>
              ) : null}
            </ul>
          )}
        </section>
        <section className="st-card">
          <h2>Needs a look</h2>
          {needsLook.paintings.length === 0 && needsLook.emptyFrames.length === 0 ? <p className="st-muted">All good.</p> : (
            <ul className="st-list">
              {needsLook.emptyFrames.map((frame) => (
                <li key={frame.spotId}><span className="st-tag warn">Empty frame</span><span className="st-grow">{frame.label}</span><Link href={frame.href}>Fill</Link></li>
              ))}
              {needsLook.paintings.map((work) => (
                <li key={work.id}>
                  <span className="st-thumb" style={work.imageUrl ? { backgroundImage: `url(${work.imageUrl})` } : undefined} />
                  <span className="st-grow">{work.title}<br /><span className="st-small st-muted">{work.problems.join(' · ')}</span></span>
                  <Link href={work.href}>Fix</Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  )
}
