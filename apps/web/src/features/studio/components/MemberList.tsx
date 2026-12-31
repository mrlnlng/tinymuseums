'use client'

import Link from 'next/link'
import { useMemo, useState } from 'react'
import { giveStampsAction } from '../actions'
import { contactsCsv, memberMatches } from '../metrics-service'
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
  news: boolean
  status: string | null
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

const EITHER = { '': null, yes: true, no: false } as const
type Either = keyof typeof EITHER

function downloadEmails(members: readonly MemberItem[]) {
  const csv = contactsCsv(members.map((m) => ({ ...m, name: m.name === 'No name yet' ? '' : m.name, joined: new Date(m.joined) })))
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = `tiny-museum-members-${new Date().toISOString().slice(0, 10)}.csv`
  document.body.append(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** Filtered and downloaded here rather than by address, so a searched email never lands in a URL or a log. */
export default function MemberList({ members, giftKey, maxGift }: { members: MemberItem[]; giftKey: string; maxGift: number }) {
  const [search, setSearch] = useState('')
  const [sort, setSort] = useState<Sort>('joined')
  const [only, setOnly] = useState(false)
  const [news, setNews] = useState<Either>('')
  const [confirmed, setConfirmed] = useState<Either>('')
  const [limit, setLimit] = useState(PAGE)
  const [chosen, setChosen] = useState<string[]>([])
  const [amount, setAmount] = useState('')
  const [sent, setSent] = useState(false)
  const found = useMemo(() => members
    .filter((m) => memberMatches(m, { text: search, verified: only, news: EITHER[news], confirmed: EITHER[confirmed] }))
    .sort(compare(sort)), [members, search, sort, only, news, confirmed])

  return (
    <section className="st-card">
      <div className="st-find">
        <input type="search" value={search} onChange={(e) => { setSearch(e.target.value); setLimit(PAGE) }} placeholder="Find a name or email" aria-label="Find a name or email" autoComplete="off" />
        <label>Sort by{' '}
          <select value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
            {SORTS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
        </label>
        <label>Newsletter{' '}
          <select value={news} onChange={(e) => setNews(e.target.value as Either)}>
            <option value="">On or off</option><option value="yes">On</option><option value="no">Off</option>
          </select>
        </label>
        <label>Email{' '}
          <select value={confirmed} onChange={(e) => setConfirmed(e.target.value as Either)}>
            <option value="">Confirmed or not</option><option value="yes">Confirmed</option><option value="no">Not confirmed</option>
          </select>
        </label>
        <label><input type="checkbox" checked={only} onChange={(e) => setOnly(e.target.checked)} /> Verified only</label>
        <span className="st-small st-muted" role="status">{found.length.toLocaleString('en-US')} {found.length === 1 ? 'member' : 'members'}</span>
        <button type="button" className="st-btn primary" disabled={found.length === 0} onClick={() => downloadEmails(found)}>Download this list</button>
      </div>
      <form className="st-find" action={giveStampsAction} onSubmit={() => setSent(true)}>
        <input type="hidden" name="key" value={giftKey} />
        {chosen.map((id) => <input key={id} type="hidden" name="id" value={id} />)}
        <label>Stamps to give{' '}
          <input type="number" name="amount" inputMode="numeric" min={1} max={maxGift} step={1} required value={amount} onChange={(e) => setAmount(e.target.value)} />
        </label>
        <button type="submit" className="st-btn primary" disabled={sent || chosen.length === 0}>
          {chosen.length === 0 ? 'Tick members below' : `Give ${amount || 'stamps'} to ${chosen.length.toLocaleString('en-US')} ${chosen.length === 1 ? 'member' : 'members'}`}
        </button>
        {chosen.length ? <button type="button" className="st-btn quiet" onClick={() => setChosen([])}>Untick all</button> : null}
      </form>
      {found.length === 0 ? <p className="st-muted">Nobody matches.</p> : (
        <div className="st-people">
          <table className="data" aria-label="Every member">
            <thead><tr><th>Give</th><th>Member</th><th>Joined</th><th>Last active</th><th>Stamps</th><th>Bought</th><th>Fish</th><th>Paintings</th></tr></thead>
            <tbody>
              {found.slice(0, limit).map((m) => (
                <tr key={m.id}>
                  <td>
                    <label className="st-tick"><input type="checkbox" aria-label={`Give stamps to ${m.name}`} checked={chosen.includes(m.id)}
                      onChange={(e) => setChosen(e.target.checked ? [...chosen, m.id] : chosen.filter((id) => id !== m.id))} /></label>
                  </td>
                  <td>
                    <Link href={`/studio/metrics/people/${m.id}`}>{m.name}</Link>{m.verified ? <VerifiedBadge /> : null}
                    <div className="st-small st-muted">{m.email}{m.confirmed ? '' : ' · not confirmed'}{m.news ? ' · newsletter on' : ''}</div>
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
