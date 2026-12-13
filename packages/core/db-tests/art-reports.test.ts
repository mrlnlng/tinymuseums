import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { after, test } from 'node:test'
import { REPORTS_PER_DEVICE_PER_DAY, REPORT_THRESHOLD, reportArt } from '../src/domain/art-reports.ts'
import { closePool, query } from '../src/infra/db.ts'

after(() => closePool())

const report = (
  paintingId: string,
  n: string,
  over: Partial<Parameters<typeof reportArt>[0]> = {},
) =>
  reportArt({
    paintingId,
    reporterKey: `r-${n}`,
    deviceKey: `d-${n}`,
    ipKey: `ip-${n}`,
    byOwner: false,
    ...over,
  })

test('three reporters on distinct devices and IPs reach the threshold', async () => {
  const p = randomUUID()
  const tag = randomUUID()
  assert.equal(REPORT_THRESHOLD, 3)
  const a = await report(p, `${tag}a`)
  const b = await report(p, `${tag}b`)
  assert.equal(b.thresholdReached, false)
  assert.equal(a.status, 'accepted')
  const c = await report(p, `${tag}c`)
  assert.deepEqual(c, { status: 'accepted', distinct: 3, thresholdReached: true })
})

test('three accounts sharing one device do not reach the threshold', async () => {
  const p = randomUUID()
  const tag = randomUUID()
  let last
  for (const n of ['a', 'b', 'c']) last = await report(p, `${tag}${n}`, { deviceKey: `d-${tag}` })
  assert.equal(last?.distinct, 1)
  assert.equal(last?.thresholdReached, false)
})

test('three accounts sharing one IP do not reach the threshold', async () => {
  const p = randomUUID()
  const tag = randomUUID()
  let last
  for (const n of ['a', 'b', 'c']) last = await report(p, `${tag}${n}`, { ipKey: `ip-${tag}` })
  assert.equal(last?.distinct, 1)
  assert.equal(last?.thresholdReached, false)
})

test('a duplicate report changes nothing', async () => {
  const p = randomUUID()
  const tag = randomUUID()
  await report(p, tag)
  const again = await report(p, tag)
  assert.deepEqual(again, { status: 'duplicate', distinct: 1, thresholdReached: false })
  const rows = await query('select 1 from art_reports where painting_id = $1', [p])
  assert.equal(rows.length, 1)
})

test('the 11th report from one device in 24 hours is rate limited', async () => {
  const tag = randomUUID()
  for (let i = 0; i < REPORTS_PER_DEVICE_PER_DAY; i++) {
    const r = await report(randomUUID(), `${tag}${i}`, { deviceKey: `d-${tag}` })
    assert.equal(r.status, 'accepted')
  }
  const p = randomUUID()
  const limited = await report(p, `${tag}x`, { deviceKey: `d-${tag}` })
  assert.equal(limited.status, 'rate_limited')
  assert.equal((await query('select 1 from art_reports where painting_id = $1', [p])).length, 0)
})

test('one report from the owner reaches the threshold', async () => {
  const r = await report(randomUUID(), randomUUID(), { byOwner: true })
  assert.deepEqual(r, { status: 'accepted', distinct: 1, thresholdReached: true })
})

test('reports before since are not counted', async () => {
  const p = randomUUID()
  const tag = randomUUID()
  await report(p, `${tag}a`)
  await report(p, `${tag}b`)
  await query(`update art_reports set at = now() - interval '2 hours' where painting_id = $1`, [p])
  const since = new Date(Date.now() - 60 * 60 * 1000)
  const c = await report(p, `${tag}c`, { since })
  assert.deepEqual(c, { status: 'accepted', distinct: 1, thresholdReached: false })
})
