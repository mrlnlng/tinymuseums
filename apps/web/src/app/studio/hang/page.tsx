import Link from 'next/link'
import { notFound } from 'next/navigation'
import Message from '@/shared/components/Message'
import HangBoard from '@/features/studio/components/HangBoard'
import { discardLocationAction, publishLocationAction } from '@/features/studio/actions'
import { hangService } from '@/features/studio/hang-service-instance'
import { requireHallOwner } from '@/shared/lib/session'

export const dynamic = 'force-dynamic'

export default async function HangPage({ searchParams }: { searchParams: Promise<{ room?: string; m?: string; k?: string }> }) {
  const { room, m, k } = await searchParams
  const artist = await requireHallOwner()
  // The board's read model lives in the service so GET /api/studio/hang shows the same rooms,
  // wall, tray and elsewhere labels as this page.
  const board = await hangService.board(artist, room)
  if (!board) notFound()
  const { states, state, works, tray } = board

  return (
    <>
      <div className="st-top">
        <div>
          <h1>Hang paintings</h1>
          <p>Drag paintings onto the wall. Nothing changes for visitors until you publish.</p>
        </div>
        <div className="st-actions">
          <form action={discardLocationAction}>
            <input type="hidden" name="location" value={state.id} />
            <button className="st-btn quiet" type="submit" disabled={!state.unpublished}>Discard changes</button>
          </form>
          <form action={publishLocationAction}>
            <input type="hidden" name="location" value={state.id} />
            <button className="st-btn primary" type="submit" disabled={!state.unpublished}>Publish {state.label.replace(/^The /, 'the ')}</button>
          </form>
        </div>
      </div>

      <nav className="st-tabs" aria-label="Rooms">
        {states.map((s) => (
          <Link key={s.id} className="st-tab" href={`/studio/hang?room=${s.id}`} aria-current={s.id === state.id ? 'page' : undefined}>
            {s.label}{s.unpublished ? <span className="st-dot" aria-label="changes waiting" /> : null}
          </Link>
        ))}
      </nav>

      <Message m={m} k={k} />

      <HangBoard key={state.id} state={state} works={works} tray={tray} />
    </>
  )
}
