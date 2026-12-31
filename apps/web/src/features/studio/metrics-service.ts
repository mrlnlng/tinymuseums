import type { AuthedArtist, MemberContact, MetricSectionId } from '@tiny/core'

// Every section, and the old tabs whose links should still open the right one.
const SECTION: Readonly<Record<string, MetricSectionId>> = {
  visitors: 'visitors', members: 'members', stamps: 'stamps', art: 'art', play: 'play', community: 'community',
  features: 'visitors', rooms: 'art', painting: 'art', pond: 'play', games: 'play',
}

/** The Metrics page's periods; null is all time. */
export const METRIC_RANGES: readonly { days: number | null; key: string; label: string }[] = [
  { days: 1, key: '1', label: '24 hours' },
  { days: 7, key: '7', label: '7 days' },
  { days: 30, key: '30', label: '30 days' },
  { days: 90, key: '90', label: '90 days' },
  { days: null, key: 'all', label: 'All time' },
]

export function metricRange(value: unknown) {
  return METRIC_RANGES.find((range) => range.key === value) ?? METRIC_RANGES[1]
}

/** The section `?show=` opens; null leaves them all closed. */
export function metricSection(value: unknown): MetricSectionId | null {
  return typeof value === 'string' && Object.hasOwn(SECTION, value) ? SECTION[value] : null
}

export function metricValue(value: number | null, as?: 'duration' | 'percent' | 'decimal'): string {
  if (value === null || value === undefined) return '—'
  if (as === 'percent') return `${Math.round(value * 100)}%`
  if (as === 'decimal') return value.toLocaleString('en-US', { maximumFractionDigits: 1 })
  if (as === 'duration') {
    const s = Math.round(value / 1000)
    if (s < 60) return `${s}s`
    if (s < 3600) return `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, '0')}s`
    if (s < 86_400) return `${Math.floor(s / 3600)}h ${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}m`
    return `${Math.floor(s / 86_400)}d ${Math.floor((s % 86_400) / 3600)}h`
  }
  return Math.round(value).toLocaleString('en-US')
}

// A spreadsheet runs a cell that starts with one of these as a formula; a leading apostrophe makes it text.
const cell = (value: string) => {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value
  return `"${safe.replace(/"/g, '""')}"`
}

export function contactsCsv(members: readonly MemberContact[]): string {
  const rows = members.map((m) => [
    m.email, m.name, m.joined.toISOString().slice(0, 10), m.confirmed ? 'yes' : 'no', m.news ? 'yes' : 'no', m.status ?? '',
  ])
  // The mark at the start tells Excel the names are UTF-8.
  return '\uFEFF' + [['Email', 'Name', 'Joined', 'Email confirmed', 'Wants museum news', 'Delivery problem'], ...rows]
    .map((row) => row.map(cell).join(',')).join('\r\n') + '\r\n'
}

export interface MemberFilter {
  text: string
  verified: boolean
  /** null is either way */
  news: boolean | null
  confirmed: boolean | null
}

export function memberMatches(m: { name: string; email: string; verified: boolean; news: boolean; confirmed: boolean }, by: MemberFilter): boolean {
  const text = by.text.trim().toLowerCase()
  return (!by.verified || m.verified)
    && (by.news === null || m.news === by.news)
    && (by.confirmed === null || m.confirmed === by.confirmed)
    && (!text || m.name.toLowerCase().includes(text) || m.email.toLowerCase().includes(text))
}

export interface ContactsDeps {
  currentArtist: () => Promise<AuthedArtist | null>
  mayUseStudio: (artist: AuthedArtist | null) => boolean
  memberContacts: () => Promise<MemberContact[]>
}

/** The email download: the hall owner only, never cached. */
export function createContactsDownload(deps: ContactsDeps) {
  return async (): Promise<Response> => {
    const headers = { 'cache-control': 'private, no-store' }
    const artist = await deps.currentArtist()
    if (!artist) return Response.json({ error: 'unauthorized' }, { status: 401, headers })
    if (!deps.mayUseStudio(artist)) return Response.json({ error: 'forbidden' }, { status: 403, headers })
    const day = new Date().toISOString().slice(0, 10)
    return new Response(contactsCsv(await deps.memberContacts()), {
      headers: {
        ...headers,
        'content-type': 'text/csv; charset=utf-8',
        'content-disposition': `attachment; filename="tiny-museum-members-${day}.csv"`,
        'x-content-type-options': 'nosniff',
      },
    })
  }
}
