import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { after, test } from 'node:test'
import { closePool, query } from '../src/infra/db.ts'
import { MEDIA_RETENTION_DAYS, purgeRetiredMedia, retireMedia } from '../src/media/retired.ts'
import { getStorage } from '../src/media/storage.ts'

after(() => closePool())

const DAY = 24 * 60 * 60 * 1000
const exists = (key: string) => getStorage().get(key).then(() => true, () => false)

test('a replaced file stays for the retention period, then is deleted', async () => {
  const storage = getStorage()
  const key = `pieces/test-${randomBytes(6).toString('hex')}/frame/v1.webp`
  await storage.put(key, Buffer.from('old frame'), 'image/webp')
  const now = new Date()
  await retireMedia([key], now)
  await retireMedia([key], new Date(now.getTime() + 5 * DAY)) // retiring again keeps the first date
  assert.equal(await purgeRetiredMedia(new Date(now.getTime() + (MEDIA_RETENTION_DAYS - 1) * DAY)), 0)
  assert.ok(await exists(key), 'still there a day before its time')
  const deleted = await purgeRetiredMedia(new Date(now.getTime() + (MEDIA_RETENTION_DAYS + 1) * DAY))
  assert.ok(deleted >= 1)
  assert.equal(await exists(key), false)
  assert.equal((await query(`select 1 from media_retired where key = $1`, [key])).length, 0)
})

test('a retired key that a piece names again is kept and forgotten', async () => {
  const tag = randomBytes(6).toString('hex')
  const [artist] = await query<{ id: string }>(
    `insert into artists (slug, display_name, email, password_hash) values ($1, 'Test', $2, 'x') returning id`,
    [`media-${tag}`, `media-${tag}@example.test`],
  )
  const key = `pieces/test-${tag}/frame/v6.webp`
  await query(`insert into pieces (artist_id, title, flattened_key) values ($1, 'Test', $2)`, [artist.id, key])
  await getStorage().put(key, Buffer.from('a frame a piece names again'), 'image/webp')
  await retireMedia([key], new Date(Date.now() - (MEDIA_RETENTION_DAYS + 1) * DAY))
  await purgeRetiredMedia()
  assert.ok(await exists(key), 'the file a piece names is kept')
  assert.equal((await query(`select 1 from media_retired where key = $1`, [key])).length, 0)
})
