import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { after, test } from 'node:test'
import { METRIC_SECTIONS, memberContacts, museumMetrics, type MetricSectionId } from '../src/domain/museum-metrics.ts'
import { signUp } from '../src/domain/members.ts'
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
