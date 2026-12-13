import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { after, test } from 'node:test'
import { REPORTS_PER_DEVICE_PER_DAY, REPORT_THRESHOLD, listArtReports, moderateArt, reportArt } from '../src/domain/art-reports.ts'
import { closeLot, createLot } from '../src/domain/auction.ts'
import { signUp } from '../src/domain/members.ts'
import { closePool, query, queryOne } from '../src/infra/db.ts'

after(() => closePool())

let painterId: Promise<string> | undefined
async function painter(): Promise<string> {
  painterId ??= (async () => {
    const result = await signUp(`reports-${randomBytes(8).toString('hex')}@example.test`, 'correct horse')
    assert.ok('member' in result, `sign-up failed: ${JSON.stringify(result)}`)
    return result.member.id
  })()
  return painterId
}

async function painting(): Promise<string> {
  const row = await queryOne<{ id: string }>(
    `insert into paintings (painter_id, canvas_id) values ($1, 'postcard') returning id`,
    [await painter()],
  )
  return row!.id
}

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
  const p = await painting()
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
  const p = await painting()
  const tag = randomUUID()
  let last
  for (const n of ['a', 'b', 'c']) last = await report(p, `${tag}${n}`, { deviceKey: `d-${tag}` })
  assert.equal(last?.distinct, 1)
  assert.equal(last?.thresholdReached, false)
})

test('three accounts sharing one IP do not reach the threshold', async () => {
  const p = await painting()
  const tag = randomUUID()
  let last
  for (const n of ['a', 'b', 'c']) last = await report(p, `${tag}${n}`, { ipKey: `ip-${tag}` })
  assert.equal(last?.distinct, 1)
  assert.equal(last?.thresholdReached, false)
})

test('a duplicate report changes nothing', async () => {
  const p = await painting()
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
    const r = await report(await painting(), `${tag}${i}`, { deviceKey: `d-${tag}` })
    assert.equal(r.status, 'accepted')
  }
  const p = await painting()
  const limited = await report(p, `${tag}x`, { deviceKey: `d-${tag}` })
  assert.equal(limited.status, 'rate_limited')
  assert.equal((await query('select 1 from art_reports where painting_id = $1', [p])).length, 0)
})

test('one report from the owner reaches the threshold', async () => {
  const r = await report(await painting(), randomUUID(), { byOwner: true })
  assert.deepEqual(r, { status: 'accepted', distinct: 1, thresholdReached: true })
})

test('reports before since are not counted', async () => {
  const p = await painting()
  const tag = randomUUID()
  await report(p, `${tag}a`)
  await report(p, `${tag}b`)
  await query(`update art_reports set at = now() - interval '2 hours' where painting_id = $1`, [p])
  const since = new Date(Date.now() - 60 * 60 * 1000)
  const c = await report(p, `${tag}c`, { since })
  assert.deepEqual(c, { status: 'accepted', distinct: 1, thresholdReached: false })
})

test('hide withdraws an open lot and restore starts a new review', async () => {
  const owner = await painter()
  const id = await painting()
  await query("update paintings set owner_id = $2, status = 'listed' where id = $1", [id, owner])
  const lot = await queryOne<{ id: string }>(
    `insert into auction_lots (painting_id, seller_id, reserve, appraisal, closes_at)
     values ($1, $2, 0, 100, now() - interval '1 hour') returning id`,
    [id, owner],
  )
  const tag = randomUUID()
  for (const n of ['a', 'b', 'c']) await report(id, `${tag}${n}`)
  assert.equal(await closeLot(lot!.id), 'skipped')
  assert.equal((await queryOne<{ status: string }>(
    'select status from auction_lots where id = $1', [lot!.id],
  ))?.status, 'withdrawn')
  const hidden = await queryOne<{ status: string; hidden_at: Date }>(
    'select status, hidden_at from paintings where id = $1', [id],
  )
  assert.equal(hidden?.status, 'signed')
  assert.ok(hidden.hidden_at)
  assert.deepEqual(await createLot(owner, id, 'none'), { ok: false, reason: 'not_signed' })
  assert.ok((await listArtReports()).some((item) => item.id === id && item.distinct === 3))

  assert.equal(await moderateArt(id, 'restore'), true)
  assert.ok(!(await listArtReports()).some((item) => item.id === id))
  assert.deepEqual(await report(id, `${tag}a`), { status: 'accepted', distinct: 1, thresholdReached: false })
})
