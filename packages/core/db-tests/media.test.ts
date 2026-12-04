import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { after, test } from 'node:test'
import { closePool, query } from '../src/infra/db.ts'
import { MEDIA_RETENTION_DAYS, purgeRetiredMedia, retireMedia } from '../src/media/retired.ts'
import { getStorage } from '../src/media/storage.ts'
import { mediaAudience } from '../src/media/audience.ts'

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

test("members' photos and unpublished art are their owner's; a live artist's art is public", async () => {
  const tag = randomBytes(6).toString('hex')
  const artist = async (status: string) => {
    const [row] = await query<{ id: string }>(
      `insert into artists (slug, display_name, email, password_hash, status) values ($1, 'Test', $2, 'x', $3) returning id`,
      [`aud-${status}-${tag}`, `aud-${status}-${tag}@example.test`, status],
    )
    const [piece] = await query<{ id: string }>(`insert into pieces (artist_id, title) values ($1, 'P') returning id`, [row.id])
    return { id: row.id, piece: piece.id }
  }
  const live = await artist('live')
  const draft = await artist('draft')
  const member = '0b0e6c1e-8a4e-4c1f-9a51-3f3b7d2a9c10'

  assert.deepEqual(await mediaAudience(`members/${member}/photos/x.jpg`), { member })
  assert.deepEqual(await mediaAudience(`artists/${live.id}/originals/abc.png`), { artist: live.id })
  assert.equal(await mediaAudience(`artists/${live.id}/derivatives/a/w640.webp`), 'public')
  assert.equal(await mediaAudience(`pieces/${live.piece}/frame/v6.webp`), 'public')
  assert.deepEqual(await mediaAudience(`artists/${draft.id}/derivatives/a/w640.webp`), { artist: draft.id })
  assert.deepEqual(await mediaAudience(`pieces/${draft.piece}/sketch/v1.png`), { artist: draft.id })
  assert.equal(await mediaAudience('pieces/not-a-uuid/frame/v1.webp'), 'public')
  assert.equal(await mediaAudience('static/hall/door.webp'), 'public')
})

test('a rendered frame also gets lossless PNG tiers, named by the hall and the artist page', async () => {
  const { default: sharp } = await import('sharp')
  const { handleDerivatives, handleRenderDisplay } = await import('../src/handlers.ts')
  const { getArtistPage } = await import('../src/domain/artists.ts')
  const tag = randomBytes(6).toString('hex')
  const [artist] = await query<{ id: string }>(
    `insert into artists (slug, display_name, email, password_hash, status) values ($1, 'Test', $2, 'x', 'live') returning id`,
    [`png-${tag}`, `png-${tag}@example.test`],
  )
  const original = await sharp({ create: { width: 900, height: 1200, channels: 3, background: '#3a7bd5' } }).png().toBuffer()
  const key = `artists/${artist.id}/originals/${tag}.png`
  await getStorage().put(key, original, 'image/png')
  const [asset] = await query<{ id: string }>(
    `insert into assets (artist_id, storage_key, mime, bytes) values ($1, $2, 'image/png', $3) returning id`,
    [artist.id, key, original.length],
  )
  const [piece] = await query<{ id: string }>(
    `insert into pieces (artist_id, title, asset_id, order_index) values ($1, 'Blue', $2, 1) returning id`,
    [artist.id, asset.id],
  )
  await handleDerivatives(asset.id)
  await handleRenderDisplay(artist.id)

  const page = await getArtistPage(`png-${tag}`)
  const pieceDto = page?.pieces.find((p) => p.id === piece.id)
  const urls = pieceDto?.framePngUrls
  assert.ok(urls, 'the artist page names the PNG tiers')
  // The unframed JPEG widths ride beside the unchanged wide imageUrl: 900 px source -> 320 and 640.
  assert.deepEqual(pieceDto?.imageVariants.map((v) => v.width), [320, 640])
  assert.equal(pieceDto?.imageUrl, pieceDto?.imageVariants.at(-1)?.url)
  for (const variant of pieceDto?.imageVariants ?? []) {
    assert.ok(variant.url.endsWith(`w${variant.width}.jpg`))
    assert.ok(variant.height > 0 && variant.bytes > 0)
  }
  const [row] = await query<{ flattened_key: string; flattened_width: number; flattened_height: number }>(
    `select flattened_key, flattened_width, flattened_height from pieces where id = $1`,
    [piece.id],
  )
  for (const tier of [640, 1024]) {
    const png = await getStorage().get(row.flattened_key.replace(/\.webp$/, `@${tier}.png`))
    const meta = await sharp(png).metadata()
    assert.equal(meta.format, 'png')
    assert.equal(Math.max(meta.width!, meta.height!), Math.min(tier, Math.max(row.flattened_width, row.flattened_height)))
    assert.ok(urls[String(tier)].endsWith(`@${tier}.png`))
  }
})
