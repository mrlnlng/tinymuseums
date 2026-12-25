import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { after, test } from 'node:test'
import { METRIC_SECTIONS, memberContacts, museumMetrics, type MetricSectionId } from '../src/domain/museum-metrics.ts'
import { giveStamps, listMembers, memberReport, memberVerified, setMemberVerified } from '../src/domain/member-directory.ts'
import { exportMember, signUp } from '../src/domain/members.ts'
import { personalRoomFor } from '../src/domain/rooms.ts'
import { buyCopy, claim, grantWelcome } from '../src/domain/wallet.ts'
import { VISIT_FEATURES } from '../src/visit-features.ts'
import { closePool, query } from '../src/infra/db.ts'

after(() => closePool())

const stat = async (section: MetricSectionId, label: string, days: number | null = 7) =>
  (await museumMetrics(section, days)).stats.find((s) => s.label === label)?.value ?? null

test('every section reads for every period', async () => {
  for (const { id } of METRIC_SECTIONS) {
    for (const days of [1, 7, 30, 90, null]) {
      const section = await museumMetrics(id, days)
      assert.ok(section.stats.length > 0, id)
      for (const s of section.stats) assert.ok(s.value === null || Number.isFinite(s.value), `${id}: ${s.label} is ${s.value}`)
      for (const t of section.tables) for (const row of t.rows) assert.equal(row.length, t.columns.length, `${id}: ${t.title}`)
      for (const c of section.charts) assert.equal(c.days.length, Math.max(7, days ?? 90), `${id}: ${c.title}`)
    }
  }
})

test('a member, a purchase and a visit move their numbers, and old ones stay out of a short period', async () => {
  const before = { fresh: await stat('members', 'New members'), things: await stat('stamps', 'Things bought'), visits: await stat('visitors', 'Visits') }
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
  assert.equal(await stat('members', 'New members'), before.fresh! + 1)
  assert.equal(await stat('stamps', 'Things bought'), before.things! + 2)
  assert.equal(await stat('visitors', 'Visits'), before.visits! + 1)
  const used = await museumMetrics('features', 7)
  assert.ok(used.tables.flatMap((t) => t.rows).find((row) => row[0] === VISIT_FEATURES.map)![1] as number >= 3)
  assert.equal(used.tables.flatMap((t) => t.rows).length, Object.keys(VISIT_FEATURES).length, 'each feature once')
  assert.ok((await museumMetrics('stamps', 7)).tables.some((t) => t.rows.some((row) => row[0] === 'Mug (furniture)' || row[0] === 'Mug (decoration)')))

  const contact = (await memberContacts()).find((m) => m.email === email)
  assert.equal(contact?.news, false)
  assert.equal(contact?.confirmed, false)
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
  const earned = await stat('stamps', 'Stamps earned')
  assert.equal(await giveStamps([id, other.member.id, id, randomUUID(), 'not-an-id'], 50, gift), 2)
  assert.equal(await giveStamps([id, other.member.id], 50, gift), 0, 'the same form sent twice')
  for (const bad of [0, -5, 1.5, NaN, 10_001]) assert.equal(await giveStamps([id], bad, randomUUID()), 0)
  assert.equal(await purse(id), mine + 50)
  assert.equal(await purse(other.member.id), theirs + 50)
  assert.equal(await stat('stamps', 'Stamps earned'), earned, 'a gift is not earned')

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
