import { ITEMS } from '../economy/catalog.ts'
import { query, queryOne } from '../infra/db.ts'
import { nameFromSeed } from '../presence/names.ts'
import { VISIT_FEATURES, VISIT_LANDMARKS, type VisitFeature, type VisitLandmark } from '../visit-features.ts'

/**
 * The Studio's Metrics page: everything the museum records, in counts. The headline numbers sit on top and the
 * sections below repeat none of them. Nothing here names a member; the one list that does, `memberContacts`, is
 * only for the owner's email download.
 */
export const METRIC_SECTIONS = [
  { id: 'visitors', label: 'Visitors' },
  { id: 'members', label: 'Members' },
  { id: 'stamps', label: 'Stamps & shopping' },
  { id: 'art', label: 'Rooms, painting & auctions' },
  { id: 'play', label: 'Pond & games' },
  { id: 'community', label: 'Community & site speed' },
] as const

export type MetricSectionId = (typeof METRIC_SECTIONS)[number]['id']

export interface MetricStat {
  label: string
  value: number | null
  /** How to print the value; a plain number when absent. */
  as?: 'duration' | 'percent' | 'decimal'
  note?: string
}

export interface MetricTable {
  title: string
  columns: string[]
  rows: (string | number)[][]
}

export interface MetricDays {
  title: string
  unit: string
  days: { day: string; value: number }[]
}

/** One headed block of numbers inside a section. */
export interface MetricPart {
  title: string
  about: string
  stats: MetricStat[]
  charts: MetricDays[]
  tables: MetricTable[]
}

type Row = Record<string, number | null>
// Sums are read as ::float: past 2^31 an ::int makes the whole query fail.
/** $1 is the number of days, or null for all time. */
const since = (column: string) => `($1::int is null or ${column} > now() - make_interval(days => $1::int))`
const share = (part: number | null, whole: number | null) => (whole ? (part ?? 0) / whole : null)

/** "1 member", "1,234 members". */
const some = (n: number | null, what: string) => `${(n ?? 0).toLocaleString('en-US')} ${what}${n === 1 ? '' : 's'}`

async function one(sql: string, params: unknown[] = []): Promise<Row> {
  return (await queryOne<Row>(sql, params)) ?? {}
}

async function table(title: string, columns: string[], sql: string, params: unknown[] = [], name = (key: string) => key): Promise<MetricTable> {
  const rows = await query<{ key: string; n: number; m?: number | string | null }>(sql, params)
  return { title, columns, rows: rows.map((row) => [name(row.key), row.n, ...(columns.length > 2 ? [row.m ?? '—'] : [])]) }
}

/** One count per UTC day, quiet days included; at most the last 90. */
export async function byDay(title: string, unit: string, days: number | null, from: string, at: string, what = 'count(*)', extra: unknown[] = []): Promise<MetricDays> {
  const rows = await query<{ day: string; value: number }>(
    `select d.day::date::text as day, coalesce(c.n, 0)::float as value
       from generate_series((now() at time zone 'utc')::date - ($1::int - 1), (now() at time zone 'utc')::date, interval '1 day') as d(day)
       left join (select (${at} at time zone 'utc')::date as day, ${what} as n from ${from}
                   where ${at} > now() - make_interval(days => $1::int + 1) group by 1) c on c.day = d.day::date
      order by d.day`,
    [Math.min(90, Math.max(7, days ?? 90)), ...extra],
  )
  return { title, unit, days: rows }
}

export const words = (id: string) => {
  const text = id.replace(/[-_]+/g, ' ').trim()
  return text.charAt(0).toUpperCase() + text.slice(1)
}
const COLLECTION: Record<string, string> = { furniture: 'furniture', decor: 'decoration', wall: 'wall decor', originals: 'framed original' }

/** "prop:reading-armchair" as "Reading armchair (furniture)". */
export function itemName(id: string): string {
  const item = ITEMS[id]
  const kind = item ? COLLECTION[item.collection] ?? words(item.collection).toLowerCase() : id.split(':')[0]
  return `${words(id.slice(id.indexOf(':') + 1))} (${kind})`
}

export const EARNED: Record<string, string> = {
  welcome: 'Welcome gift', coin: 'Hidden coins', secret: 'Hall secrets found', art: 'Looking at paintings', game: 'Games',
  note: 'Guest board notes', sweep: 'Sweeping their room', pondCatch: 'Pond catches', pondTreasure: 'Pond treasure',
  pondBounty: 'Pond bounties', pondSpecial: 'Fish of the day', pondJunk: 'Trades with Wade', auction: 'Paintings sold',
  rps: 'Rock paper scissors', exchange: 'Pearls exchanged', sothebys: 'Paintings sold (old price)', paintkit: 'Paint kits', admin: 'Test unlocks', gift: 'Gifts from the museum',
}

/** Every dated thing a member does that is kept, for who was active when. */
export const ACTIVITY = `(
  select member_id, at from coin_claims where source <> 'gift'
  union all select member_id, at from wallet_items where price > 0
  union all select member_id, at from pond_catches
  union all select member_id, at from pond_photos
  union all select member_id, at from odyssey_scores
  union all select member_id, at from minigame_scores
  union all select member_id, created_at from member_sessions
  union all select member_id, updated_at from member_slots
  union all select painter_id, created_at from paintings) as activity`

const TIME = [[10, 'Under 10 seconds'], [60, '10 seconds to 1 minute'], [300, '1 to 5 minutes'], [900, '5 to 15 minutes'], [1800, '15 to 30 minutes'], [Infinity, 'Over 30 minutes']] as const

const LANDMARKS: Record<VisitLandmark, string> = {
  entrance: 'Came in', cafe: 'Reached the café', guest_board: 'Reached the guest board', gift_shop: 'Reached the gift shop',
}
const LANDINGS: Record<string, string> = { '/': 'Landing', '/museum': 'Museum', '/a/[slug]': 'Artist wall', other: 'Other' }

export interface MetricsTop {
  stats: MetricStat[]
  chart: MetricDays
  /** The one number each section shows while it is closed. */
  keys: Record<MetricSectionId, MetricStat>
}

/** The top of the Metrics page. `days` null is all time. */
export async function metricsTop(days: number | null): Promise<MetricsTop> {
  const p = [days]
  const [visits, members, stamps, rest, chart] = await Promise.all([
    one(`select count(distinct coalesce(period_visitor, day || '|' || visitor))::int as visitors, count(*)::int as visits,
                (percentile_cont(0.5) within group (order by duration_ms))::float as time, sum(duration_ms)::float as "all" from visits where ${since('recorded_at')}`, p),
    one(`select (select count(*) from members)::int as total, (select count(*) from members where ${since('created_at')})::int as fresh,
                (select count(distinct member_id) from ${ACTIVITY} where ${since('at')})::int as active`, p),
    one(`select (select coalesce(sum(amount), 0) from coin_claims where source not in ('admin', 'gift') and ${since('at')})::float as earned,
                (select count(distinct member_id) from coin_claims where source not in ('admin', 'gift') and ${since('at')})::int as earners,
                (select coalesce(sum(price), 0) from wallet_items where price > 0 and ${since('at')})::float as spent,
                (select coalesce(sum(count), 0) from wallet_items where price > 0 and ${since('at')})::float as items,
                (select count(distinct member_id) from wallet_items where price > 0 and ${since('at')})::int as buyers`, p),
    one(`select (select count(*) from paintings where origin = 'member' and signed_at is not null and ${since('signed_at')})::int as paintings,
                (select count(*) from rooms where kind = 'personal')::int as rooms,
                (select count(*) from pond_catches where ${since('at')})::int as fish,
                (select count(*) from guest_notes where ${since('created_at')})::int as notes`, p),
    byDay('Visits by day', 'visits', days, 'visits', 'recorded_at'),
  ])
  return {
    stats: [
      { label: 'Unique visitors', value: visits.visitors }, { label: 'Visits', value: visits.visits },
      { label: 'Usual visit length', value: visits.time, as: 'duration', note: (visits.visits ?? 0) > 1 ? 'half stay longer' : undefined },
      { label: 'New members', value: members.fresh },
      { label: 'Active members', value: members.active, note: 'did something in this period' },
      { label: 'Stamps earned', value: stamps.earned, note: `by ${some(stamps.earners, 'member')}` },
      { label: 'Stamps spent', value: stamps.spent, note: `by ${some(stamps.buyers, 'member')}` },
      { label: 'Paintings finished', value: rest.paintings },
    ],
    chart,
    keys: {
      visitors: { label: 'hours spent in the museum', value: visits.all === null ? null : visits.all / 3_600_000, as: 'decimal' },
      members: { label: members.total === 1 ? 'member in all' : 'members in all', value: members.total },
      stamps: { label: 'things bought', value: stamps.items },
      art: { label: 'personal rooms', value: rest.rooms },
      play: { label: 'fish caught', value: rest.fish },
      community: { label: 'new guest board notes', value: rest.notes },
    },
  }
}

async function visitors(days: number | null): Promise<MetricPart> {
  const p = [days]
  const where = since('recorded_at')
  const [totals, chart, device, hours, weekday, again, buckets, reach, paintings, landing] = await Promise.all([
    one(`select count(*)::int as visits, (percentile_cont(0.5) within group (order by interactions))::float as "usualTaps", avg(duration_ms)::float as mean,
                max(duration_ms)::float as longest, avg(interactions)::float as taps, avg(paintings)::float as paintings,
                count(*) filter (where duration_ms < 10000)::int as short from visits where ${where}`, p),
    byDay('Unique visitors by day', 'daily visitors', days, 'visits', 'recorded_at', 'count(distinct visitor)'),
    table('Device', ['Device', 'Visits', 'Average minutes'],
      `select device as key, count(*)::int as n, round(avg(duration_ms) / 60000.0, 1)::float as m from visits where ${where} group by 1 order by n desc`, p, words),
    table('Hour of the day (UTC)', ['Hour', 'Visits'],
      `select to_char(recorded_at at time zone 'utc', 'HH24:00') as key, count(*)::int as n from visits where ${where} group by 1 order by 1`, p),
    table('Day of the week (UTC)', ['Day', 'Visits'],
      `select to_char(recorded_at at time zone 'utc', 'FMDay') as key, count(*)::int as n from visits where ${where}
        group by 1, extract(isodow from recorded_at at time zone 'utc') order by extract(isodow from recorded_at at time zone 'utc')`, p),
    table('How often they came', ['Visits each', 'Visitors'],
      `select case when v >= 10 then '10 or more' when v >= 5 then '5 to 9' when v >= 2 then '2 to 4' else 'Once' end as key, count(*)::int as n
         from (select count(*) as v from visits where ${where} group by coalesce(period_visitor, day || '|' || visitor)) t group by 1 order by min(v)`, p),
    query<{ bucket: number; n: number }>(
      `select width_bucket(duration_ms / 1000.0, array[10, 60, 300, 900, 1800]::numeric[]) as bucket, count(*)::int as n from visits where ${where} group by 1`, p),
    query<{ rank: number; n: number }>(
      `select r.rank, count(v.id)::int as n from generate_series(0, $2::int) as r(rank)
         left join visits v on v.furthest_rank >= r.rank and ${since('v.recorded_at')} group by 1 order by 1`, [days, VISIT_LANDMARKS.length - 1]),
    query<{ paintings: number; n: number }>(`select paintings, count(*)::int as n from visits where ${where} group by 1 order by 1`, p),
    table('Landing page', ['Page', 'Visits'], `select page as key, count(*)::int as n from visits where ${where} group by 1 order by n desc`, p, (id) => LANDINGS[id] ?? id),
  ])
  const part = (n: number) => (totals.visits ? `${Math.round((n / totals.visits) * 100)}%` : '—')
  return {
    title: 'Visits',
    about: 'Counted without cookies, signed in or not. A returning visitor counts once in the total and once a day in the chart; a changed network or browser counts as someone new.',
    stats: [
      { label: 'Average visit length', value: totals.mean, as: 'duration' }, { label: 'Longest visit', value: totals.longest, as: 'duration' },
      { label: 'Taps and keys a visit', value: totals.taps, as: 'decimal', note: totals.usualTaps === null ? undefined : `usually ${totals.usualTaps}` }, { label: 'Paintings reached a visit', value: totals.paintings, as: 'decimal' },
      { label: 'Left within 10 seconds', value: share(totals.short, totals.visits), as: 'percent' },
    ],
    charts: [chart],
    tables: [
      { title: 'How far they got', columns: ['Point in the hall', 'Visits', 'Share'], rows: reach.map((row) => [LANDMARKS[VISIT_LANDMARKS[row.rank]], row.n, part(row.n)]) },
      { title: 'Paintings reached', columns: ['Paintings', 'Visits', 'Share'], rows: paintings.map((row) => [row.paintings === 0 ? 'None' : String(row.paintings), row.n, part(row.n)]) },
      landing, again, { title: 'How long they stayed', columns: ['Time', 'Visits'], rows: TIME.map(([, label], i) => [label, buckets.find((b) => b.bucket === i)?.n ?? 0]) }, device, weekday, hours,
    ],
  }
}

async function members(days: number | null): Promise<MetricPart> {
  const [totals, active, returned, chart, letters, looks, wear] = await Promise.all([
    one(`select count(*)::int as total, count(*) filter (where email_verified_at is not null)::int as confirmed, count(*) filter (where news_opt_in)::int as news,
                count(*) filter (where email_status is not null)::int as bounced from members`),
    one(`select count(distinct member_id) filter (where at > now() - interval '1 day')::int as day,
                count(distinct member_id) filter (where at > now() - interval '7 days')::int as week,
                count(distinct member_id) filter (where at > now() - interval '30 days')::int as month from ${ACTIVITY}`),
    one(`select count(*)::int as old, count(*) filter (where gap >= interval '1 day')::int as day,
                count(*) filter (where gap >= interval '7 days')::int as week, count(*) filter (where created_at < now() - interval '7 days')::int as old7
           from (select m.created_at, a.last - m.created_at as gap from members m
                  left join (select member_id, max(at) as last from ${ACTIVITY} group by 1) a on a.member_id = m.id where m.created_at < now() - interval '1 day') t`),
    byDay('New members by day', 'new members', days, 'members', 'created_at'),
    table('Letters opened (the story)', ['Letter', 'Members'],
      `select l.id as key, count(*)::int as n from member_slots s, jsonb_array_elements_text(s.doc -> 'opened') as l(id)
        where s.slot = 'letters' and jsonb_typeof(s.doc -> 'opened') = 'array' group by 1 order by length(l.id), l.id`, [], (id) => `Letter ${id}`),
    table('Characters worn now', ['Character', 'Members'],
      `select coalesce(doc #>> '{character,v}', 'bunny') as key, count(*)::int as n from member_slots where slot = 'outfit' group by 1 order by n desc, 1`, [], words),
    table('Clothes worn now', ['Piece', 'Members'],
      `select doc #>> array[k, 'v'] as key, count(*)::int as n from member_slots, unnest(array['costume', 'top', 'bow', 'shoes']) as k
        where slot = 'outfit' and doc #>> array[k, 'v'] is not null group by 1 order by n desc, 1 limit 20`, [], words),
  ])
  return {
    title: 'Members',
    about: 'People with an account. Active means they did something the museum keeps: earned, bought, fished, painted, played or changed their look.',
    stats: [
      { label: 'Confirmed their email', value: share(totals.confirmed, totals.total), as: 'percent', note: `${some(totals.confirmed, 'member')}` },
      { label: 'Want museum news', value: totals.news, note: 'only they may be sent news' },
      { label: 'Emails that bounce or complained', value: totals.bounced },
      { label: 'Active in the last day', value: active.day }, { label: 'Active in the last 7 days', value: active.week }, { label: 'Active in the last 30 days', value: active.month },
      { label: 'Came back after a day', value: share(returned.day, returned.old), as: 'percent', note: 'of members older than a day' },
      { label: 'Came back after a week', value: share(returned.week, returned.old7), as: 'percent', note: 'of members older than a week' },
    ],
    charts: [chart],
    tables: [letters, looks, wear],
  }
}

async function stamps(days: number | null): Promise<MetricPart> {
  const p = [days]
  const [purses, chart, sources, spent] = await Promise.all([
    one(`select coalesce(sum(balance), 0)::float as total, avg(balance)::float as mean,
                (percentile_cont(0.5) within group (order by balance))::float as median, max(balance)::int as most from wallets`),
    byDay('Stamps earned by day', 'stamps', days, `(select * from coin_claims where source not in ('admin', 'gift')) c`, 'at', 'sum(amount)'),
    table('Where stamps come from', ['Source', 'Stamps', 'Members'],
      `select source as key, sum(amount)::float as n, count(distinct member_id)::int as m from coin_claims where ${since('at')} group by 1 order by n desc`, p,
      (id) => EARNED[id] ?? words(id)),
    query<{ item_id: string; copies: number; buyers: number; stamps: number }>(
      `select item_id, sum(count)::float as copies, count(*)::int as buyers, sum(price)::float as stamps from wallet_items
        where price > 0 and ${since('at')} group by 1 order by buyers desc, stamps desc, item_id`, p),
  ])
  const kinds = new Map<string, { copies: number; stamps: number }>()
  for (const row of spent) {
    const kind = words(ITEMS[row.item_id]?.collection ?? row.item_id.split(':')[0])
    const sum = kinds.get(kind) ?? { copies: 0, stamps: 0 }
    kinds.set(kind, { copies: sum.copies + row.copies, stamps: sum.stamps + row.stamps })
  }
  return {
    title: 'Stamps',
    about: 'Lasting things bought: furniture, walls, clothes, rooms. Bait, paint and canvases are used up, so their sales are not in the spending here. A piece bought more than once counts on the day of the first.',
    stats: [
      { label: 'Stamps in all purses now', value: purses.total },
      { label: 'Usual purse now', value: purses.median, as: 'decimal' }, { label: 'Average purse now', value: purses.mean, as: 'decimal' },
      { label: 'Biggest purse now', value: purses.most },
    ],
    charts: [chart],
    tables: [
      sources,
      { title: 'What stamps are spent on', columns: ['Kind', 'Bought', 'Stamps'], rows: [...kinds].sort((a, b) => b[1].stamps - a[1].stamps).map(([kind, sum]) => [kind, sum.copies, sum.stamps]) },
      { title: 'Bought by the most members', columns: ['Item', 'Members', 'Bought', 'Stamps'], rows: spent.slice(0, 40).map((row) => [itemName(row.item_id), row.buyers, row.copies, row.stamps]) },
      { title: 'Never bought in this period', columns: ['Item', 'Price'],
        rows: Object.keys(ITEMS).filter((id) => !ITEMS[id].earnedBy && !ITEMS[id].starter && ITEMS[id].price > 0 && !spent.some((row) => row.item_id === id)).map((id) => [itemName(id), ITEMS[id].price]) },
    ],
  }
}

async function roomsSection(days: number | null): Promise<MetricPart> {
  const mine = `rooms where kind = 'personal'`
  const things = (kind: string, zone = '') => `select p ->> 'ref' as key, count(distinct slug)::int as n from rooms, jsonb_array_elements(published) as p
      where rooms.kind = 'personal' and p ->> 'kind' = '${kind}' ${zone} group by 1 order by n desc, 1 limit 25`
  const [totals, sizes, props, walls, chart] = await Promise.all([
    one(`select count(*) filter (where visibility = 'open')::int as open, count(*) filter (where ${since('updated_at')})::int as changed,
                avg(props)::float as props, max(props)::int as most, sum(paintings)::int as paintings, count(*) filter (where paintings > 0)::int as galleries
           from (select *, (select count(*) from jsonb_array_elements(published) p where p ->> 'kind' = 'prop') as props,
                           (select count(*) from jsonb_array_elements(published) p where p ->> 'kind' = 'painting') as paintings from ${mine}) r`, [days]),
    table('Room sizes owned', ['Size', 'Members'], `select item_id as key, count(*)::int as n from wallet_items where item_id like 'room:%' group by 1 order by n desc`, [], (id) => words(id.slice(5))),
    table('Furniture put out most', ['Piece', 'Rooms'], things('prop'), [], words),
    table('Walls and floors in use', ['Finish', 'Rooms'], things('finish'), [], words),
    byDay('New rooms by day', 'new rooms', days, `(select * from ${mine}) r`, 'created_at'),
  ])
  return {
    title: 'Personal rooms',
    about: 'Members’ own rooms as visitors see them now.',
    stats: [
      { label: 'Changed in this period', value: totals.changed },
      { label: 'Doors open to anyone', value: totals.open }, { label: 'Things in a room', value: totals.props, as: 'decimal', note: 'on average' },
      { label: 'Things in the fullest room', value: totals.most },
      { label: 'Members’ paintings on walls', value: totals.paintings ?? 0, note: `in ${some(totals.galleries, 'room')}` },
    ],
    charts: [chart],
    tables: [props, walls, sizes],
  }
}

async function painting(days: number | null): Promise<MetricPart> {
  const p = [days]
  const [made, lots, chart, canvases, buyers, originals] = await Promise.all([
    one(`select count(*) filter (where ${since('created_at')})::int as started, count(distinct painter_id) filter (where ${since('created_at')})::int as painters,
                avg(stroke_count) filter (where signed_at is not null and ${since('signed_at')})::float as strokes,
                (avg(extract(epoch from signed_at - created_at) * 1000) filter (where signed_at is not null and ${since('signed_at')}))::float as time,
                count(*) filter (where hidden_at is not null)::int as hidden,
                (select count(*) from paint_starter_kits where ${since('claimed_at')})::int as kits,
                (select count(*) from art_reports where ${since('at')})::int as reports from paintings where origin = 'member'`, p),
    one(`select count(*) filter (where ${since('opens_at')})::int as listed, count(*) filter (where status = 'open')::int as open,
                count(*) filter (where status = 'sold' and ${since('closed_at')})::int as sold, count(*) filter (where status = 'unsold' and ${since('closed_at')})::int as unsold,
                avg(price) filter (where status = 'sold' and ${since('closed_at')})::float as price, max(price) filter (where status = 'sold' and ${since('closed_at')})::int as best,
                coalesce(sum(payout) filter (where status = 'sold' and ${since('closed_at')}), 0)::float as paid from auction_lots`, p),
    byDay('Paintings finished by day', 'paintings', days, `(select * from paintings where origin = 'member') p`, 'signed_at'),
    table('Blank canvases waiting', ['Canvas', 'Canvases', 'Members'], `select canvas_id as key, sum(count)::float as n, count(*)::int as m from paint_canvases where count > 0 group by 1 order by n desc`, [], words),
    table('Who the auction sold to', ['Buyer', 'Paintings', 'Stamps'],
      `select coalesce(buyer_profile, 'Unknown') as key, count(*)::int as n, sum(price)::float as m from auction_lots where status = 'sold' and ${since('closed_at')} group by 1 order by n desc`, p, words),
    table('Framed originals bought', ['Original', 'Members', 'Stamps'],
      `select item_id as key, count(*)::int as n, sum(price)::float as m from wallet_items where item_id like 'prop:original-%' and price > 0 and ${since('at')} group by 1 order by n desc, 1`, p, itemName),
  ])
  return {
    title: 'Painting & auctions',
    about: 'What members paint in My Studio, and what the auction makes of it.',
    stats: [
      { label: 'Paintings started', value: made.started, note: `by ${some(made.painters, 'member')}` },
      { label: 'Strokes in a painting', value: made.strokes, as: 'decimal', note: 'on average' },
      { label: 'From first stroke to signed', value: made.time, as: 'duration', note: 'on average' },
      { label: 'Free starter kits taken', value: made.kits },
      { label: 'Put up for auction', value: lots.listed, note: `${lots.open ?? 0} open now` }, { label: 'Sold', value: lots.sold, note: `${lots.unsold ?? 0} did not sell` },
      { label: 'Average sale', value: lots.price, as: 'decimal', note: 'stamps' }, { label: 'Best sale', value: lots.best, note: 'stamps' },
      { label: 'Paid to painters', value: lots.paid, note: 'stamps' },
      { label: 'Reports about paintings', value: made.reports }, { label: 'Paintings hidden now', value: made.hidden },
    ],
    charts: [chart],
    tables: [originals, buyers, canvases],
  }
}

async function pond(days: number | null): Promise<MetricPart> {
  const p = [days]
  const [totals, now, chart, species, tiers, places, bait] = await Promise.all([
    one(`select count(distinct member_id)::int as anglers, max(size_cm)::float as biggest, count(*) filter (where variant <> 'normal')::int as special,
                count(*) filter (where tier = 'legendary')::int as legendary, count(distinct species)::int as kinds,
                (select count(*) from pond_bounty_claims where ${since('at')})::int as bounties, (select count(*) from pond_special_claims where ${since('at')})::int as specials,
                (select count(*) from pond_photos where ${since('at')})::int as photos, (select count(distinct member_id) from pond_photos where ${since('at')})::int as photographers
           from pond_catches where ${since('at')}`, p),
    one(`select count(*) filter (where owns_net)::int as nets, (select count(*) from wallet_items where item_id = 'keepsake:camera')::int as cameras,
                (select coalesce(sum(count), 0) from pond_bucket)::float as bucket from pond_state`),
    byDay('Fish caught by day', 'fish', days, 'pond_catches', 'at'),
    table('Fish by kind', ['Fish', 'Caught', 'Biggest (cm)'], `select species as key, count(*)::int as n, round(max(size_cm)::numeric, 1)::float as m from pond_catches where ${since('at')} group by 1 order by n desc, 1`, p, words),
    table('Fish by rarity', ['Rarity', 'Caught', 'Members'], `select tier as key, count(*)::int as n, count(distinct member_id)::int as m from pond_catches where ${since('at')} group by 1 order by n desc`, p, words),
    table('Where photos are taken', ['Place', 'Photos'], `select coalesce(place, 'pond') as key, count(*)::int as n from pond_photos where ${since('at')} group by 1 order by n desc`, p, words),
    table('Bait in members’ boxes now', ['Bait', 'Pieces', 'Members'], `select bait_id as key, sum(count)::float as n, count(*)::int as m from wallet_bait where count > 0 group by 1 order by n desc`, [], words),
  ])
  return {
    title: 'Lily Pond',
    about: 'Fishing and photos, by members. Guests’ catches are not kept.',
    stats: [
      { label: 'Members who caught fish', value: totals.anglers }, { label: 'Kinds caught', value: totals.kinds },
      { label: 'Legendary catches', value: totals.legendary }, { label: 'Special colours', value: totals.special },
      { label: 'Biggest fish (cm)', value: totals.biggest, as: 'decimal' }, { label: 'Bounties claimed', value: totals.bounties },
      { label: 'Fish of the day claimed', value: totals.specials }, { label: 'Photos taken', value: totals.photos, note: `by ${some(totals.photographers, 'member')}` },
      { label: 'Members with a camera', value: now.cameras }, { label: 'Members with a net', value: now.nets }, { label: 'Items in Wade’s buckets now', value: now.bucket },
    ],
    charts: [chart],
    tables: [species, tiers, places, bait],
  }
}

async function games(days: number | null): Promise<MetricPart> {
  const p = [days]
  const uses = (name: VisitFeature) => `coalesce(sum((features ->> '${name}')::int), 0)::float`
  const [dash, claims, played, chart, scores] = await Promise.all([
    one(`select count(*)::int as players, max(points)::int as best, avg(points)::float as mean, max(seconds)::float * 1000 as longest,
                count(*) filter (where ${since('at')})::int as records from odyssey_scores`, p),
    one(`select count(*) filter (where source = 'game')::int as runs, coalesce(sum(amount) filter (where source = 'game'), 0)::float as stamps,
                count(distinct member_id) filter (where source = 'game')::int as players, count(*) filter (where source = 'rps')::int as rps from coin_claims where ${since('at')}`, p),
    one(`select ${uses('odyssey_start')} as started, ${uses('odyssey_finish')} as finished, ${uses('sketch_start')} as mini, ${uses('sketch_finish')} as "miniDone",
                ${uses('rps_invite')} as invites from visits where ${since('recorded_at')}`, p),
    byDay('Game rounds that paid stamps', 'rounds', days, `(select * from coin_claims where source = 'game') c`, 'at'),
    table('Best Odyssey Dash scores', ['Score', 'Members'],
      `select case when points >= 1000 then '1000 or more' when points >= 500 then '500 to 999' when points >= 200 then '200 to 499' when points >= 50 then '50 to 199' else 'Under 50' end as key,
              count(*)::int as n from odyssey_scores group by 1 order by min(points)`),
  ])
  return {
    title: 'Games',
    about: 'Runs started and finished count everyone; stamps and best scores are members only. Odyssey Dash runs are counted from 24 December 2026.',
    stats: [
      { label: 'Odyssey Dash runs started', value: played.started, note: `${played.finished ?? 0} finished` },
      { label: 'Members with a Dash score', value: dash.players }, { label: 'New Dash records', value: dash.records, note: 'personal bests in this period' },
      { label: 'Best Dash score', value: dash.best }, { label: 'Average best score', value: dash.mean, as: 'decimal' }, { label: 'Longest best run', value: dash.longest, as: 'duration' },
      { label: 'Mini games started', value: played.mini, note: `${played.miniDone ?? 0} finished` },
      { label: 'Rounds that paid stamps', value: claims.runs, note: `${some(claims.stamps, 'stamp')} to ${some(claims.players, 'member')}` },
      { label: 'Rock paper scissors wins', value: claims.rps, note: `${played.invites ?? 0} invites sent` },
    ],
    charts: [chart],
    tables: [scores],
  }
}

async function community(days: number | null): Promise<MetricPart> {
  const p = [days]
  const [totals, chart, colours, reports] = await Promise.all([
    one(`select (select count(*) from guest_notes)::int as notes,
                (select count(*) from guest_notes where hidden_at is not null)::int as hidden,
                (select avg(char_length(message)) from guest_notes where ${since('created_at')})::float as length,
                (select count(*) from bug_reports where ${since('created_at')})::int as bugs, (select count(*) from bug_reports where resolved_at is null)::int as open,
                (select count(*) from follows where confirmed_at is not null)::int as followers, (select count(*) from inquiries where ${since('created_at')})::int as inquiries,
                (select count(*) from inquiries)::int as asked`, p),
    byDay('Guest board notes by day', 'notes', days, 'guest_notes', 'created_at'),
    table('Note colours', ['Colour', 'Notes'], `select color as key, count(*)::int as n from guest_notes where ${since('created_at')} group by 1 order by n desc`, p, words),
    table('Bug reports by page', ['Page', 'Reports'], `select page as key, count(*)::int as n from bug_reports where ${since('created_at')} group by 1 order by n desc limit 20`, p),
  ])
  return {
    title: 'Community',
    about: 'What people leave for each other and for you. Chat messages are never stored; only how many were sent is counted, under Visitors.',
    stats: [
      { label: 'Guest board notes in all', value: totals.notes }, { label: 'Notes hidden', value: totals.hidden },
      { label: 'Letters in a note', value: totals.length, as: 'decimal', note: 'on average' },
      { label: 'Bug reports', value: totals.bugs, note: `${totals.open ?? 0} still open` }, { label: 'Artist followers', value: totals.followers }, { label: 'Enquiries to artists', value: totals.inquiries, note: `${totals.asked ?? 0} in all` },
    ],
    charts: [chart],
    tables: [colours, reports],
  }
}

const GROUPS: [string, VisitFeature[]][] = [
  ['Getting around', ['start_visit', 'map', 'map_trip', 'stairs', 'atelier', 'pond', 'own_room', 'other_room', 'leave', 'help']],
  ['Paintings and the hall', ['painting', 'walkthrough_step', 'shop_link', 'gift_shop', 'coin', 'statue', 'helm', 'matcha', 'cafe_cat', 'cafe_poster', 'beanbag']],
  ['Other people', ['chat_message', 'rps_invite', 'npc_talk', 'letter', 'guest_board', 'guest_note_read', 'guest_note_posted']],
  ['Dressing up and their room', ['costume_on', 'costume_off', 'character', 'atelier_bag', 'item_kept', 'backpack', 'market', 'market_buy', 'wall_painting']],
  ['Making and playing', ['easel', 'art_store', 'auction_desk', 'cast', 'photo', 'album', 'odyssey_start', 'odyssey_finish', 'sketch_open', 'sketch_start', 'sketch_surprise', 'sketch_finish', 'sketch_share']],
  ['Stamps and settings', ['coins_earned', 'daily_cap_reached', 'coins_invite_shown', 'music_toggle', 'volume', 'bug_report']],
]

async function features(days: number | null): Promise<MetricPart> {
  const [totals, used] = await Promise.all([
    one(`select count(*)::int as visits from visits where ${since('recorded_at')}`, [days]),
    query<{ key: string; uses: number; visits: number }>(
      `select f.key, sum(f.value::int)::float as uses, count(*)::int as visits from visits, jsonb_each_text(features) as f(key, value)
        where ${since('recorded_at')} group by 1`, [days]),
  ])
  const found = new Map(used.map((row) => [row.key, row]))
  const grouped = new Set(GROUPS.flatMap(([, names]) => names))
  const rest = (Object.keys(VISIT_FEATURES) as VisitFeature[]).filter((name) => !grouped.has(name))
  const groups: [string, VisitFeature[]][] = rest.length ? [...GROUPS, ['Everything else', rest]] : GROUPS
  return {
    title: 'What people use',
    about: 'Everyone, signed in or not. A zero means nobody used it. The map, chat, pond, market, painting and Odyssey Dash counts start on 24 December 2026, and only games on the newest version send them.',
    stats: [
      { label: 'Things used', value: used.filter((row) => Object.hasOwn(VISIT_FEATURES, row.key)).length, note: `of ${Object.keys(VISIT_FEATURES).length}` },
    ],
    charts: [],
    tables: groups.map(([title, names]) => ({
      title,
      columns: ['What', 'Times', 'Visits', 'Share of visits'],
      rows: names.map((name) => ({ name, row: found.get(name) })).sort((a, b) => (b.row?.visits ?? 0) - (a.row?.visits ?? 0))
        .map(({ name, row }) => [VISIT_FEATURES[name], row?.uses ?? 0, row?.visits ?? 0, totals.visits ? `${Math.round(((row?.visits ?? 0) / totals.visits) * 100)}%` : '—']),
    })),
  }
}

const READ: Record<MetricSectionId, ((days: number | null) => Promise<MetricPart>)[]> = {
  visitors: [visitors, features], members: [members], stamps: [stamps], art: [roomsSection, painting], play: [pond, games], community: [community],
}

/** What one section shows once it is open. `days` null is all time. */
export function museumMetrics(section: MetricSectionId, days: number | null): Promise<MetricPart[]> {
  return Promise.all(READ[section].map((read) => read(days)))
}

export interface MemberContact {
  email: string
  name: string
  joined: Date
  confirmed: boolean
  news: boolean
  status: string | null
}

/** Everyone with an account, oldest first, for the owner's download. */
export async function memberContacts(): Promise<MemberContact[]> {
  const rows = await query<Omit<MemberContact, 'name'> & { display_name: string | null; name_seed: number | null }>(
    `select email::text as email, display_name, name_seed, created_at as joined, email_verified_at is not null as confirmed,
            news_opt_in as news, email_status as status from members order by created_at, id`,
  )
  return rows.map(({ display_name, name_seed, ...row }) => ({ ...row, name: display_name ?? (name_seed === null ? '' : nameFromSeed(name_seed)) }))
}
