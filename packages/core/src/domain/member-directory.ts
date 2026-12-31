import { query, queryOne } from '../infra/db.ts'
import { nameFromSeed } from '../presence/names.ts'
import { ACTIVITY, EARNED, byDay, itemName, words, type MetricDays, type MetricStat, type MetricTable } from './museum-metrics.ts'

/** The Studio's list of everyone with an account, one member's own numbers, and the owner's verified badge. */

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
const shownName = (row: { display_name: string | null; name_seed: number | null }) =>
  row.display_name ?? (row.name_seed === null ? 'No name yet' : nameFromSeed(row.name_seed))

export interface MemberListRow {
  id: string
  name: string
  email: string
  joined: Date
  lastActive: Date
  confirmed: boolean
  verified: boolean
  news: boolean
  status: string | null
  stamps: number
  things: number
  fish: number
  paintings: number
}

/** Everyone with an account, newest first. */
export async function listMembers(): Promise<MemberListRow[]> {
  const rows = await query<Omit<MemberListRow, 'name'> & { display_name: string | null; name_seed: number | null }>(
    `select m.id, m.display_name, m.name_seed, m.email::text as email, m.created_at as joined,
            greatest(m.created_at, a.last) as "lastActive", m.email_verified_at is not null as confirmed,
            m.verified_badge_at is not null as verified, m.news_opt_in as news, m.email_status as status, coalesce(w.balance, 0)::int as stamps,
            coalesce(i.n, 0)::int as things, coalesce(f.n, 0)::int as fish, coalesce(p.n, 0)::int as paintings
       from members m
       left join (select member_id, max(at) as last from ${ACTIVITY} group by 1) a on a.member_id = m.id
       left join wallets w on w.member_id = m.id
       left join (select member_id, sum(count) as n from wallet_items where price > 0 group by 1) i on i.member_id = m.id
       left join (select member_id, count(*) as n from pond_catches group by 1) f on f.member_id = m.id
       left join (select painter_id, count(*) as n from paintings where signed_at is not null group by 1) p on p.painter_id = m.id
      order by m.created_at desc, m.id`,
  )
  return rows.map(({ display_name, name_seed, ...row }) => ({ ...row, name: shownName({ display_name, name_seed }) }))
}

export interface MemberReport {
  id: string
  name: string
  email: string
  joined: Date
  lastActive: Date
  confirmed: boolean
  news: boolean
  emailStatus: string | null
  verifiedAt: Date | null
  activity: MetricDays
  groups: { title: string; stats: MetricStat[]; tables: MetricTable[] }[]
}

const day = (at: Date | null) => (at ? at.toISOString().slice(0, 10) : '—')

/** One member's own numbers, from the day they joined; null when there is no such member. */
export async function memberReport(id: string): Promise<MemberReport | null> {
  if (!UUID.test(id)) return null
  const p = [id]
  const member = await queryOne<{
    display_name: string | null; name_seed: number | null; email: string; joined: Date; lastActive: Date
    confirmed: boolean; news: boolean; emailStatus: string | null; verifiedAt: Date | null
  }>(
    `select display_name, name_seed, email::text as email, created_at as joined,
            greatest(created_at, (select max(at) from ${ACTIVITY} where member_id = $1)) as "lastActive",
            email_verified_at is not null as confirmed, news_opt_in as news, email_status as "emailStatus", verified_badge_at as "verifiedAt"
       from members where id = $1`, p)
  if (!member) return null

  type Row = Record<string, number | null>
  const one = async (sql: string) => (await queryOne<Row>(sql, p)) ?? {}
  const [activity, money, earned, items, room, art, works, pond, fish, games, sessions, slots] = await Promise.all([
    byDay('Days they were active', 'things done', 90, `(select at from ${ACTIVITY} where member_id = $2) mine`, 'at', 'count(*)', [id]),
    one(`select (select balance from wallets where member_id = $1)::int as balance,
                (select coalesce(sum(amount), 0) from coin_claims where member_id = $1 and source not in ('admin', 'gift'))::int as earned,
                (select coalesce(sum(price), 0) from wallet_items where member_id = $1)::int as spent,
                (select coalesce(sum(count), 0) from wallet_items where member_id = $1 and price > 0)::int as bought`),
    query<{ source: string; stamps: number; times: number }>(
      `select source, sum(amount)::int as stamps, count(*)::int as times from coin_claims where member_id = $1 group by 1 order by 2 desc`, p),
    query<{ item_id: string; count: number; price: number; at: Date }>(
      `select item_id, count, price, at from wallet_items where member_id = $1 order by at desc, item_id`, p),
    queryOne<{ visibility: string; updated_at: Date; things: number; paintings: number }>(
      `select visibility, updated_at, (select count(*) from jsonb_array_elements(published) x where x ->> 'kind' = 'prop')::int as things,
              (select count(*) from jsonb_array_elements(published) x where x ->> 'kind' = 'painting')::int as paintings
         from rooms where owner_member_id = $1 and kind = 'personal'`, p),
    one(`select count(*)::int as started, count(*) filter (where signed_at is not null)::int as finished,
                (select count(*) from auction_lots where seller_id = $1)::int as listed,
                (select count(*) from auction_lots where seller_id = $1 and status = 'sold')::int as sold,
                (select coalesce(sum(payout), 0) from auction_lots where seller_id = $1 and status = 'sold')::int as paid,
                (select count(*) from art_reports r join paintings q on q.id = r.painting_id where q.painter_id = $1)::int as reports
           from paintings where painter_id = $1 and origin = 'member'`),
    query<{ title: string | null; status: string; signed_at: Date | null; stroke_count: number }>(
      `select title, status, signed_at, stroke_count from paintings where painter_id = $1 and origin = 'member' order by created_at desc limit 100`, p),
    one(`select count(*)::int as fish, count(distinct species)::int as kinds, max(size_cm)::float as biggest,
                count(*) filter (where tier = 'legendary')::int as legendary,
                (select count(*) from pond_photos where member_id = $1)::int as photos,
                (select count(*) from pond_bounty_claims where member_id = $1)::int as bounties,
                (select count(*) from pond_special_claims where member_id = $1)::int as specials
           from pond_catches where member_id = $1`),
    query<{ species: string; n: number; biggest: number; last: Date }>(
      `select species, count(*)::int as n, round(max(size_cm)::numeric, 1)::float as biggest, max(at) as last from pond_catches where member_id = $1 group by 1 order by 2 desc, 1`, p),
    one(`select (select points from odyssey_scores where member_id = $1)::int as best,
                (select seconds * 1000 from odyssey_scores where member_id = $1)::float as longest,
                (select points from minigame_scores where member_id = $1 and game = 'colorrecall')::int as colour,
                (select points from minigame_scores where member_id = $1 and game = 'sketch')::int as sketch,
                count(*) filter (where source = 'game')::int as rounds, count(*) filter (where source = 'rps')::int as rps
           from coin_claims where member_id = $1`),
    one(`select count(*)::int as open, count(*) filter (where kind = 'native')::int as app from member_sessions where member_id = $1 and expires_at > now()`),
    query<{ slot: string; doc: Record<string, unknown> }>(`select slot, doc from member_slots where member_id = $1 and slot in ('letters', 'outfit')`, p),
  ])
  const doc = (slot: string) => slots.find((row) => row.slot === slot)?.doc ?? {}
  const letters = doc('letters').opened
  const worn = Object.entries(doc('outfit')).flatMap(([part, value]) => {
    const id = (value as { v?: unknown } | null)?.v
    return typeof id === 'string' ? [[words(part), words(id)]] : []
  })

  return {
    id, name: shownName(member), email: member.email, joined: member.joined, lastActive: member.lastActive,
    confirmed: member.confirmed, news: member.news, emailStatus: member.emailStatus, verifiedAt: member.verifiedAt, activity,
    groups: [
      {
        title: 'Account and look',
        stats: [
          { label: 'Devices signed in', value: sessions.open, note: `${sessions.app ?? 0} in the app` },
          { label: 'Story letters opened', value: Array.isArray(letters) ? letters.length : 0 },
        ],
        tables: [{ title: 'Wearing now', columns: ['Part', 'Piece'], rows: worn }],
      },
      {
        title: 'Stamps and shopping',
        stats: [
          { label: 'Stamps now', value: money.balance ?? 0 }, { label: 'Stamps earned', value: money.earned },
          { label: 'Stamps spent', value: money.spent, note: 'not bait, paint or canvases' }, { label: 'Things bought', value: money.bought },
        ],
        tables: [
          { title: 'Where their stamps came from', columns: ['Source', 'Stamps', 'Times'], rows: earned.map((row) => [EARNED[row.source] ?? words(row.source), row.stamps, row.times]) },
          { title: 'Everything they have', columns: ['Item', 'Has', 'Stamps', 'Since'], rows: items.map((row) => [itemName(row.item_id), row.count, row.price, day(row.at)]) },
        ],
      },
      {
        title: 'Their room',
        stats: room
          ? [
              { label: 'Things in the room', value: room.things }, { label: 'Paintings on the wall', value: room.paintings },
            ]
          : [],
        tables: [{ title: 'Room', columns: ['', ''], rows: room ? [['Door', words(room.visibility)], ['Last changed', day(room.updated_at)]] : [] }],
      },
      {
        title: 'Painting and auctions',
        stats: [
          { label: 'Paintings started', value: art.started }, { label: 'Paintings finished', value: art.finished },
          { label: 'Put up for auction', value: art.listed }, { label: 'Sold', value: art.sold, note: `${art.paid ?? 0} stamps paid` },
          { label: 'Reports about their paintings', value: art.reports },
        ],
        tables: [{ title: 'Their paintings', columns: ['Title', 'Strokes', 'Now', 'Signed'], rows: works.map((row) => [row.title ?? 'Untitled', row.stroke_count, words(row.status), day(row.signed_at)]) }],
      },
      {
        title: 'Lily Pond',
        stats: [
          { label: 'Fish caught', value: pond.fish }, { label: 'Kinds caught', value: pond.kinds }, { label: 'Legendary catches', value: pond.legendary },
          { label: 'Biggest fish (cm)', value: pond.biggest, as: 'decimal' }, { label: 'Photos taken', value: pond.photos },
          { label: 'Bounties claimed', value: pond.bounties }, { label: 'Fish of the day claimed', value: pond.specials },
        ],
        tables: [{ title: 'Their fish', columns: ['Fish', 'Caught', 'Biggest (cm)', 'Last'], rows: fish.map((row) => [words(row.species), row.n, row.biggest, day(row.last)]) }],
      },
      {
        title: 'Games',
        stats: [
          { label: 'Best Odyssey Dash score', value: games.best }, { label: 'That run lasted', value: games.longest, as: 'duration' },
          { label: 'Best Color Recall streak', value: games.colour }, { label: 'Best Sketch Guess streak', value: games.sketch },
          { label: 'Game rounds that paid stamps', value: games.rounds }, { label: 'Rock paper scissors wins', value: games.rps },
        ],
        tables: [],
      },
    ],
  }
}

/** Puts the owner's badge on a member or takes it off; false when there is no such member. */
export async function setMemberVerified(id: string, on: boolean): Promise<boolean> {
  if (!UUID.test(id)) return false
  const row = await queryOne(
    `update members set verified_badge_at = case when $2 then coalesce(verified_badge_at, now()) end where id = $1 returning id`, [id, on])
  return row !== null
}

export const MAX_GIFT = 10_000

/**
 * The owner gives each of these members some stamps; answers how many members got them.
 * One `key` pays a member once, so a form sent twice gives nothing more.
 */
export async function giveStamps(ids: readonly string[], amount: number, key: string): Promise<number> {
  if (!Number.isInteger(amount) || amount < 1 || amount > MAX_GIFT || !UUID.test(key)) return 0
  const given = await query(
    `with gift as (
       insert into coin_claims (member_id, claim_key, source, amount)
       select id, $3, 'gift', $2 from members where id = any($1::uuid[])
       on conflict do nothing returning member_id, amount)
     insert into wallets (member_id, balance) select member_id, amount from gift
     on conflict (member_id) do update set balance = wallets.balance + excluded.balance
     returning member_id`,
    [ids.filter((id) => UUID.test(id)), amount, `gift:${key}`])
  return given.length
}

export async function memberVerified(id: string): Promise<boolean> {
  return (await queryOne<{ on: boolean }>(`select verified_badge_at is not null as "on" from members where id = $1`, [id]))?.on ?? false
}
