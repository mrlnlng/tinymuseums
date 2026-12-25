import { listMembers } from '@tiny/core'
import MemberList from '@/features/studio/components/MemberList'
import MetricTabs from '@/features/studio/components/MetricTabs'
import Message from '@/shared/components/Message'
import { requireHallOwner } from '@/shared/lib/session'

export const dynamic = 'force-dynamic'

const day = (at: Date) => at.toISOString().slice(0, 10)

export default async function PeoplePage({ searchParams }: { searchParams: Promise<{ m?: string; k?: string }> }) {
  await requireHallOwner()
  const { m, k } = await searchParams
  const members = await listMembers()
  return (
    <>
      <div className="st-top">
        <div>
          <h1>Metrics</h1>
          <p>Everyone with an account. Choose a name to see what they have done and to verify them.</p>
        </div>
        <div className="st-actions">
          <a className="st-btn primary" href="/api/studio/members" download>Download all emails</a>
        </div>
      </div>
      <MetricTabs current="people" />
      <Message m={m} k={k} />
      <MemberList members={members.map(({ joined, lastActive, ...row }) => ({ ...row, joined: day(joined), active: day(lastActive) }))} />
    </>
  )
}
