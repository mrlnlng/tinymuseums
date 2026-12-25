'use client'

import Link from 'next/link'
import { useMemo, useState } from 'react'
import VerifiedBadge from './VerifiedBadge'

export interface MemberItem {
  id: string
  name: string
  email: string
  /** YYYY-MM-DD */
  joined: string
  active: string
  confirmed: boolean
  verified: boolean
  stamps: number
  things: number
  fish: number
  paintings: number
}

const SORTS = [
  ['joined', 'Newest'], ['active', 'Last active'], ['name', 'Name'], ['stamps', 'Most stamps'],
  ['things', 'Most bought'], ['fish', 'Most fish'], ['paintings', 'Most paintings'],
] as const
type Sort = (typeof SORTS)[number][0]
const PAGE = 100

const compare = (sort: Sort) => (a: MemberItem, b: MemberItem) => {
  if (sort === 'name') return a.name.localeCompare(b.name)
  return a[sort] < b[sort] ? 1 : a[sort] > b[sort] ? -1 : 0
}

/** Filtered here rather than by address, so a searched email never lands in a URL or a log. */
export default function MemberList({ members }: { members: MemberItem[] }) {
  const [search, setSearch] = useState('')
  const [sort, setSort] = useState<Sort>('joined')
  const [only, setOnly] = useState(false)
  const [limit, setLimit] = useState(PAGE)
  const found = useMemo(() => {
    const text = search.trim().toLowerCase()
    return members
      .filter((m) => (!only || m.verified) && (!text || m.name.toLowerCase().includes(text) || m.email.toLowerCase().includes(text)))
      .sort(compare(sort))
  }, [members, search, sort, only])

  return (
    <section className="st-card">
      <div className="st-find">
        <input type="search" value={search} onChange={(e) => { setSearch(e.target.value); setLimit(PAGE) }} placeholder="Find a name or email" aria-label="Find a name or email" autoComplete="off" />
        <label>Sort by{' '}
          <select value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
            {SORTS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
        </label>
        <label><input type="checkbox" checked={only} onChange={(e) => setOnly(e.target.checked)} /> Verified only</label>
        <span className="st-small st-muted" role="status">{found.length.toLocaleString('en-US')} {found.length === 1 ? 'member' : 'members'}</span>
      </div>
      {found.length === 0 ? <p className="st-muted">Nobody matches.</p> : (
        <div className="st-people">
          <table className="data" aria-label="Every member">
            <thead><tr><th>Member</th><th>Joined</th><th>Last active</th><th>Stamps</th><th>Bought</th><th>Fish</th><th>Paintings</th></tr></thead>
            <tbody>
              {found.slice(0, limit).map((m) => (
                <tr key={m.id}>
                  <td>
                    <Link href={`/studio/metrics/people/${m.id}`}>{m.name}</Link>{m.verified ? <VerifiedBadge /> : null}
                    <div className="st-small st-muted">{m.email}{m.confirmed ? '' : ' · not confirmed'}</div>
                  </td>
                  <td className="num">{m.joined}</td>
                  <td className="num">{m.active}</td>
                  {[m.stamps, m.things, m.fish, m.paintings].map((n, i) => <td key={i} className="num">{n.toLocaleString('en-US')}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {found.length > limit ? <button type="button" className="st-btn small" onClick={() => setLimit(limit + PAGE)}>Show more</button> : null}
    </section>
  )
}
