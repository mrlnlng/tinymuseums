import { doorRoom, type DoorRoom } from '@tiny/core'
import Message from '@/shared/components/Message'
import DoorEditor from '@/features/studio/components/DoorEditor'
import { doorsService } from '@/features/studio/doors-service-instance'
import { requireHallOwner } from '@/shared/lib/session'

export const dynamic = 'force-dynamic'

export default async function DoorsPage({ searchParams }: { searchParams: Promise<{ room?: string; m?: string; k?: string }> }) {
  const { room, m, k } = await searchParams
  await requireHallOwner()
  const { draft, published, draftRevision, paintings } = await doorsService.state()
  const start: DoorRoom = (room && doorRoom(room)?.id) || 'hall'
  return (
    <>
      <Message m={m} k={k} />
      <DoorEditor initial={draft} published={published} draftRevision={draftRevision} startRoom={start} paintings={paintings} />
    </>
  )
}
