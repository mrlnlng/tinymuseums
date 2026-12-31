import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { after, test } from 'node:test'
import { METRIC_SECTIONS, memberContacts, metricsTop, museumMetrics, type MetricSectionId } from '../src/domain/museum-metrics.ts'
import { giveStamps, listMembers, memberReport, memberVerified, setMemberVerified } from '../src/domain/member-directory.ts'
import { exportMember, signUp } from '../src/domain/members.ts'
import { personalRoomFor } from '../src/domain/rooms.ts'
import { buyCopy, claim, grantWelcome } from '../src/domain/wallet.ts'
import { summarizeVisits } from '../src/domain/visits.ts'
import { VISIT_FEATURES } from '../src/visit-features.ts'
import { closePool, query } from '../src/infra/db.ts'

after(() => closePool())

const top = async (label: string) => (await metricsTop(7)).stats.find((s) => s.label === label)?.value ?? null
const bought = async () => (await metricsTop(7)).keys.stamps.value
const tables = async (section: MetricSectionId) => (await museumMetrics(section, 7)).flatMap((part) => part.tables)

test('every section reads for every period, and no number is shown twice', async () => {
  for (const days of [1, 7, 30, 90, null]) {
    const head = await metricsTop(days)
    assert.equal(head.stats.length, 8)
    const parts = (await Promise.all(METRIC_SECTIONS.map(({ id }) => museumMetrics(id, days)))).flat()
    const stats = [...head.stats, ...Object.values(head.keys), ...parts.flatMap((part) => part.stats)]
    for (const s of stats) assert.ok(s.value === null || Number.isFinite(s.value), `${s.label} is ${s.value}`)
    assert.equal(new Set(stats.map((s) => s.label.toLowerCase())).size, stats.length)
    for (const part of parts) for (const t of part.tables) for (const row of t.rows) assert.equal(row.length, t.columns.length, `${part.title}: ${t.title}`)
    const charts = [head.chart, ...parts.flatMap((part) => part.charts)]
    assert.equal(new Set(charts.map((c) => c.title)).size, charts.length)
    for (const c of charts) assert.equal(c.days.length, Math.max(7, Math.min(90, days ?? 90)), c.title)
  }
})

test('a member, a purchase and a visit move their numbers, and old ones stay out of a short period', async () => {
  const before = { fresh: await top('New members'), things: await bought(), visits: await top('Visits') }
  const result = await signUp(`metrics-${randomUUID()}@example.test`, 'correct horse')
  assert.ok('member' in result)
  const { id, email } = result.member
  await grantWelcome(id)
  await claim(id, { source: 'coin', tzOffset: 0 }, new Date())
  await buyCopy(id, 'prop:mug', 0)
  await buyCopy(id, 'prop:mug', 1)
  await personalRoomFor(id)
  for (const age of [0, 20]) {
    await query(`insert into visits (id, day, visitor, page, device, duration_ms, features, recorded_at)
      values ($1, current_date - $2::int, 'metrics-test', '/museum', 'mobile', 60000, '{"map": 3}', now() - make_interval(days => $2::int))`, [randomUUID(), age])
  }
  assert.equal(await top('New members'), before.fresh! + 1)
  assert.equal(await bought(), before.things! + 2)
  assert.equal(await top('Visits'), before.visits! + 1)
  const used = (await museumMetrics('visitors', 7))[1]
  assert.ok(used.tables.flatMap((t) => t.rows).find((row) => row[0] === VISIT_FEATURES.map)![1] as number >= 3)
  assert.ok((await tables('visitors')).find((t) => t.title === 'How far they got')!.rows[0][1] as number >= 1)
  assert.equal(used.tables.flatMap((t) => t.rows).length, Object.keys(VISIT_FEATURES).length, 'each feature once')
  assert.ok((await tables('stamps')).some((t) => t.rows.some((row) => row[0] === 'Mug (furniture)' || row[0] === 'Mug (decoration)')))

  const contact = (await memberContacts()).find((m) => m.email === email)
  assert.equal(contact?.news, false)
  assert.equal(contact?.confirmed, false)
})

test('the notes read right at one', async () => {
  const notes = (await metricsTop(7)).stats.map((s) => s.note).concat((await Promise.all(METRIC_SECTIONS.map(({ id }) => museumMetrics(id, 7)))).flat().flatMap((part) => part.stats.map((s) => s.note)))
  assert.deepEqual(notes.filter((note) => /(^|\D)1 (members|rooms|stamps)\b/.test(note ?? '')), [])
})

test('sums past two billion still read, and match the visits report', async () => {
  await query(`insert into visits (id, day, visitor, page, device, features)
    select gen_random_uuid(), current_date, 'metrics-huge', '/museum', 'mobile', '{"cast": 100000, "odyssey_start": 100000}' from generate_series(1, 22000)`)
  try {
    const used = (await tables('visitors')).flatMap((t) => t.rows).find((row) => row[0] === VISIT_FEATURES.cast)![1] as number
    assert.ok(used >= 2_200_000_000)
    assert.equal(used, (await summarizeVisits(7)).features.find((row) => row.feature === 'cast')!.uses)
    assert.ok((await museumMetrics('play', 7))[1].stats[0].value! >= 2_200_000_000)
  } finally {
    await query(`delete from visits where visitor = 'metrics-huge'`)
  }
})

test('a painting made before signing up is in neither the finished count nor its chart', async () => {
  const chart = async () => (await museumMetrics('art', 7)).flatMap((part) => part.charts).find((c) => c.title === 'Paintings finished by day')!.days.at(-1)!.value
  const before = [await top('Paintings finished'), await chart()]
  const result = await signUp(`painter-${randomUUID()}@example.test`, 'correct horse')
  assert.ok('member' in result)
  for (const origin of ['practice', 'member']) {
    await query(`insert into paintings (painter_id, owner_id, canvas_id, origin, status, signed_at) values ($1, $1, 'small', $2, 'signed', now())`, [result.member.id, origin])
  }
  assert.deepEqual([await top('Paintings finished'), await chart()], before.map((n) => n! + 1))
})

test('every member is listed with their own numbers, and the owner can verify one', async () => {
  const result = await signUp(`directory-${randomUUID()}@example.test`, 'correct horse')
  const other = await signUp(`directory-${randomUUID()}@example.test`, 'correct horse')
  assert.ok('member' in result && 'member' in other)
  const { id, email } = result.member
  await grantWelcome(id)
  await buyCopy(id, 'prop:mug', 0)
  await personalRoomFor(id)

  const row = (await listMembers()).find((m) => m.id === id)
  assert.equal(row?.email, email)
  assert.equal(row?.things, 1)
  assert.equal(row?.verified, false)
  assert.deepEqual([row?.news, row?.status], [false, null])
  await query(`update members set news_opt_in = true, email_status = 'bounced' where id = $1`, [id])
  const changed = (await listMembers()).find((m) => m.id === id)
  assert.deepEqual([changed?.news, changed?.status], [true, 'bounced'])

  const report = await memberReport(id)
  assert.ok(report)
  assert.equal(report.activity.days.length, 90)
  assert.ok(report.activity.days.at(-1)!.value > 0)
  for (const group of report.groups) for (const t of group.tables) for (const r of t.rows) assert.equal(r.length, t.columns.length, t.title)
  const things = (r: typeof report | null) => r!.groups.flatMap((g) => g.stats).find((s) => s.label === 'Things bought')!.value
  assert.equal(things(report), 1)
  assert.equal(things(await memberReport(other.member.id)), 0, 'nobody else\'s numbers')

  const purse = async (who: string) => (await listMembers()).find((m) => m.id === who)!.stamps
  const [mine, theirs, gift] = [await purse(id), await purse(other.member.id), randomUUID()]
  const earned = await top('Stamps earned')
  assert.equal(await giveStamps([id, other.member.id, id, randomUUID(), 'not-an-id'], 50, gift), 2)
  assert.equal(await giveStamps([id, other.member.id], 50, gift), 0, 'the same form sent twice')
  for (const bad of [0, -5, 1.5, NaN, 10_001]) assert.equal(await giveStamps([id], bad, randomUUID()), 0)
  assert.equal(await purse(id), mine + 50)
  assert.equal(await purse(other.member.id), theirs + 50)
  assert.equal(await top('Stamps earned'), earned, 'a gift is not earned')

  assert.equal(await setMemberVerified(id, true), true)
  assert.equal(await memberVerified(id), true)
  assert.equal(await memberVerified(other.member.id), false)
  assert.ok((await memberReport(id))!.verifiedAt)
  assert.equal((await exportMember(id)).profile.verified, true)
  assert.equal(await setMemberVerified(id, false), true)
  assert.equal(await memberVerified(id), false)
  assert.equal(await setMemberVerified(randomUUID(), true), false)
  assert.equal(await setMemberVerified('not-an-id', true), false)
  assert.equal(await memberReport('not-an-id'), null)
})
