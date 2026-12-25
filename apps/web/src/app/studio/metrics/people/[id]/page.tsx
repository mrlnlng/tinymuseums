import Link from 'next/link'
import { notFound } from 'next/navigation'
import { memberReport } from '@tiny/core'
import { setMemberVerifiedAction } from '@/features/studio/actions'
import { DayChart, Stats, Tables } from '@/features/studio/components/MetricBlocks'
import VerifiedBadge from '@/features/studio/components/VerifiedBadge'
import Message from '@/shared/components/Message'
import { requireHallOwner } from '@/shared/lib/session'

export const dynamic = 'force-dynamic'

const day = (at: Date) => at.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })

export default async function MemberPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ m?: string; k?: string }> }) {
  await requireHallOwner()
  const [{ id }, { m, k }] = await Promise.all([params, searchParams])
  const member = await memberReport(id)
  if (!member) notFound()

  return (
    <>
      <p className="st-small"><Link href="/studio/metrics/people">← Every member</Link></p>
      <div className="st-top">
        <div>
          <h1 className="st-name">{member.name}{member.verifiedAt ? <VerifiedBadge /> : null}</h1>
          <p>{member.email}</p>
        </div>
        <form className="st-actions" action={setMemberVerifiedAction}>
          <input type="hidden" name="id" value={member.id} />
          <input type="hidden" name="verified" value={member.verifiedAt ? 'false' : 'true'} />
          <button type="submit" className={member.verifiedAt ? 'st-btn quiet' : 'st-btn primary'}>{member.verifiedAt ? 'Remove the badge' : 'Verify this member'}</button>
        </form>
      </div>
      <Message m={m} k={k} />
      <p className="st-small st-muted">
        Joined {day(member.joined)} · last active {day(member.lastActive)} · email {member.confirmed ? 'confirmed' : 'not confirmed'}
        {member.emailStatus ? ` (${member.emailStatus})` : ''} · {member.news ? 'wants museum news' : 'no museum news'}
        {member.verifiedAt ? ` · verified ${day(member.verifiedAt)}` : ' · not verified: other visitors see no badge'}
      </p>
      <DayChart chart={member.activity} />
      {member.groups.map((group) => (
        <section key={group.title} className="st-group">
          <h2>{group.title}</h2>
          {group.stats.length ? <Stats stats={group.stats} /> : null}
          <Tables tables={group.tables} />
        </section>
      ))}
      <p className="st-small st-muted">Visits, chat and guest board notes are counted without names, so they cannot be shown for one person.</p>
    </>
  )
}
