import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { AuthedArtist, MemberContact } from '@tiny/core'
import { contactsCsv, createContactsDownload, memberMatches, metricRange, metricSection, metricValue } from './metrics-service.ts'

const OWNER: AuthedArtist = { id: 'a', slug: 'owner', displayName: 'Owner', email: 'owner@example.test', status: 'live' }
const member = (o: Partial<MemberContact> = {}): MemberContact =>
  ({ email: 'mo@example.test', name: 'Mo', joined: new Date('2026-12-01T10:00:00Z'), confirmed: true, news: false, status: null, ...o })

test('only the hall owner gets the emails, and nothing is read for anyone else', async () => {
  let reads = 0
  const download = (artist: AuthedArtist | null, may: boolean) => createContactsDownload({
    currentArtist: async () => artist, mayUseStudio: () => may, memberContacts: async () => { reads++; return [member()] },
  })()
  assert.equal((await download(null, false)).status, 401)
  assert.equal((await download(OWNER, false)).status, 403)
  assert.equal(reads, 0)
  const ok = await download(OWNER, true)
  assert.equal(ok.status, 200)
  assert.equal(ok.headers.get('cache-control'), 'private, no-store')
  assert.match(ok.headers.get('content-disposition')!, /^attachment; filename="tiny-museum-members-\d{4}-\d\d-\d\d\.csv"$/)
  assert.match(await ok.text(), /"mo@example\.test","Mo","2026-12-01","yes","no",""/)
})

test('a name cannot break the file or run as a formula', () => {
  const lines = contactsCsv([member({ name: '=HYPERLINK("x")' }), member({ name: 'A, "B"', news: true, status: 'bounced' }), member({ email: '+1@example.test' })]).split('\r\n')
  assert.equal(lines.length, 5)
  assert.ok(lines[1].includes(`"'=HYPERLINK(""x"")"`))
  assert.ok(lines[2].includes('"A, ""B""","2026-12-01","yes","yes","bounced"'))
  assert.ok(lines[3].startsWith(`"'+1@example.test"`))
})

test('member filters narrow together', () => {
  const people = [
    { name: 'Ann', email: 'ann@example.test', verified: true, news: true, confirmed: true },
    { name: 'Bo', email: 'bo@example.test', verified: false, news: true, confirmed: false },
    { name: 'Cy', email: 'cy@example.test', verified: false, news: false, confirmed: true },
  ]
  const names = (by: Partial<Parameters<typeof memberMatches>[1]>) =>
    people.filter((m) => memberMatches(m, { text: '', verified: false, news: null, confirmed: null, ...by })).map((m) => m.name)
  assert.deepEqual(names({}), ['Ann', 'Bo', 'Cy'])
  assert.deepEqual(names({ news: true }), ['Ann', 'Bo'])
  assert.deepEqual(names({ news: false }), ['Cy'])
  assert.deepEqual(names({ news: true, confirmed: true }), ['Ann'])
  assert.deepEqual(names({ confirmed: false }), ['Bo'])
  assert.deepEqual(names({ verified: true }), ['Ann'])
  assert.deepEqual(names({ news: true, text: ' BO@ ' }), ['Bo'])
})

test('ranges, sections and values', () => {
  assert.equal(metricRange('all').days, null)
  assert.equal(metricRange('5').days, 7)
  assert.equal(metricSection('art'), 'art')
  assert.equal(metricSection('pond'), 'play', 'an old tab')
  assert.equal(metricSection('toString'), null)
  assert.equal(metricSection(undefined), null)
  assert.equal(metricValue(null), '—')
  assert.equal(metricValue(1234.4), '1,234')
  assert.equal(metricValue(0.256, 'percent'), '26%')
  assert.equal(metricValue(65_000, 'duration'), '1m 05s')
  assert.equal(metricValue(90_000_000, 'duration'), '1d 1h')
})
