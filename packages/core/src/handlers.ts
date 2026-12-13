import type { PoolClient } from 'pg'
import { query, queryOne, transaction } from './infra/db.ts'
import { retireMedia } from './media/retired.ts'
import sharp from 'sharp'
import { FRAME_FORMAT, FRAME_PNG_TIERS, FRAME_VERSION, renderSinglePieceFrame } from './media/collage.ts'
import { sealEpoch } from './domain/epoch.ts'
import { ImageRejected, generateDerivatives } from './media/images.ts'
import { Deferred, enqueue, type Job } from './infra/jobs.ts'
import { hit } from './infra/rate-limit.ts'
import { deliverMail, getMailer, newWorkNotice, type Message } from './infra/mail.ts'
import { SKETCH_VERSION, renderSketch } from './media/sketch.ts'
import { frameAvifKey, framePngKey, pieceFrameKey, pieceSketchKey, getStorage, type Storage } from './media/storage.ts'
import { confirmedFollowers } from './domain/audience.ts'
import { runRetention } from './domain/retention.ts'
import { closeLot, toStoredFeatures } from './domain/auction.ts'
import type { Derivative } from './types.ts'
import { ALGO_VERSION, LISTING_FLOOR_Q, appraise, appraisalOf } from './paint/price.ts'
import { appraisalInput, gridFingerprint, hueDistance } from './paint/fingerprint.ts'
import { analyze } from './paint/analyze.ts'
import { CANVASES } from './paint/canvas.ts'
import { replayBatches } from './paint/replay.ts'
import { decodeStrokes } from './paint/strokes.ts'
import type { Recipe } from './paint/pots.ts'

export async function handleDerivatives(assetId: string): Promise<void> {
  const asset = await queryOne<{ id: string; artist_id: string; storage_key: string }>(
    `select id, artist_id, storage_key from assets where id = $1`,
    [assetId],
  )
  if (!asset) return

  const storage = getStorage()
  const original = await storage.get(asset.storage_key)

  try {
    const result = await generateDerivatives(original, asset.artist_id, asset.id, storage)
    await query(
      `update assets
          set status = 'ready', width = $2, height = $3, derivatives = $4::jsonb, error = null
        where id = $1`,
      [asset.id, result.width, result.height, JSON.stringify(result.derivatives)],
    )
    await enqueue('render_display', { artistId: asset.artist_id })
  } catch (error) {
    if (!(error instanceof ImageRejected)) throw error
    await query(`update assets set status = 'failed', error = $2 where id = $1`, [
      asset.id,
      error.message,
    ])
  }
}

interface DisplayPieceRow {
  piece_id: string
  width: number
  height: number
  derivatives: Derivative[] | null
  flattened_key: string | null
  flattened_version: number
  sketch_key: string | null
  sketch_version: number
}

export async function handleRenderDisplay(artistId: string): Promise<void> {
  const rows = await query<DisplayPieceRow>(
    `select p.id as piece_id, a.width, a.height, a.derivatives,
            p.flattened_key, p.flattened_version,
            p.sketch_key, p.sketch_version
       from pieces p
       join assets a on a.id = p.asset_id
      where p.artist_id = $1
        and a.status = 'ready'`,
    [artistId],
  )
  if (rows.length === 0) return

  const storage = getStorage()
  let framed = false

  for (const row of rows) {
    if (await renderPieceFrame(row, storage)) framed = true
    await renderPieceSketch(row, storage)
  }

  if (framed) await enqueue('seal_epoch', { reason: 'framed', artistId })
}

async function renderPieceFrame(row: DisplayPieceRow, storage: Storage): Promise<boolean> {
  if (row.flattened_key && row.flattened_version === FRAME_VERSION) return false

  const aspect = row.width > 0 && row.height > 0 ? row.width / row.height : 0.7
  const output = await renderSinglePieceFrame({
    aspect,
    derivatives: row.derivatives ?? [],
    storage,
  })
  const key = pieceFrameKey(row.piece_id, FRAME_VERSION, FRAME_FORMAT.extension)
  await storage.put(key, output.buffer, FRAME_FORMAT.contentType)
  await storage.put(frameAvifKey(key), output.avif, 'image/avif')
  for (const tier of FRAME_PNG_TIERS) {
    const png = await sharp(output.buffer)
      .resize({ width: tier, height: tier, fit: 'inside', withoutEnlargement: true })
      .png({ compressionLevel: 9, adaptiveFiltering: true })
      .toBuffer()
    await storage.put(framePngKey(key, tier), png, 'image/png')
  }
  // Point the row at the new object before removing the old one: an orphaned file is harmless, a dangling key is not.
  const stale = row.flattened_key
  await query(
    `update pieces
        set flattened_key = $2,
            flattened_width = $3,
            flattened_height = $4,
            flattened_version = $5,
            flattened_thumbhash = $6
      where id = $1`,
    [row.piece_id, key, output.width, output.height, FRAME_VERSION, output.thumbhash],
  )
  // Kept for the retention period: a client holding an older hall page still names the old file.
  if (stale && stale !== key) {
    await retireMedia([stale, frameAvifKey(stale), ...FRAME_PNG_TIERS.map((tier) => framePngKey(stale, tier))])
  }
  return true
}

async function renderPieceSketch(row: DisplayPieceRow, storage: Storage): Promise<void> {
  if (row.sketch_key && row.sketch_version === SKETCH_VERSION) return

  const output = await renderSketch(row.derivatives ?? [], storage)
  if (!output) return

  const key = pieceSketchKey(row.piece_id, SKETCH_VERSION)
  await storage.put(key, output.buffer, 'image/png')
  await query(
    `update pieces
        set sketch_key = $2,
            sketch_width = $3,
            sketch_height = $4,
            sketch_version = $5
      where id = $1`,
    [row.piece_id, key, output.width, output.height, SKETCH_VERSION],
  )
  if (row.sketch_key && row.sketch_key !== key) await retireMedia([row.sketch_key])
}

/** Renders a signed painting: full image at 2x and a 256 px thumb, stored under fixed keys. Idempotent. */
export async function handleRenderPainting(paintingId: string): Promise<void> {
  const p = await queryOne<{ canvas_id: string; status: string; render_key: string | null; thumb_key: string | null }>(
    `select canvas_id, status, render_key, thumb_key from paintings where id = $1`,
    [paintingId],
  )
  if (!p || p.status === 'active' || p.status === 'scraped' || (p.render_key && p.thumb_key)) return
  const canvas = CANVASES[p.canvas_id as keyof typeof CANVASES]
  if (!canvas) return

  await renderPainting(paintingId, canvas, await paintingBatches(paintingId, canvas))
}

async function renderPainting(
  paintingId: string,
  canvas: { w: number; h: number },
  batches: Awaited<ReturnType<typeof paintingBatches>>,
): Promise<void> {
  const rgba = replayBatches(canvas.w, canvas.h, batches)
  const full = await sharp(Buffer.from(rgba), { raw: { width: canvas.w, height: canvas.h, channels: 4 } })
    .resize({ width: canvas.w * 2, height: canvas.h * 2, kernel: 'lanczos3' })
    .png({ compressionLevel: 9 })
    .toBuffer()
  const thumb = await sharp(full).resize({ width: 256, withoutEnlargement: true }).png({ compressionLevel: 9 }).toBuffer()

  const storage = getStorage()
  const renderKey = `paintings/${paintingId}/render.png`
  const thumbKey = `paintings/${paintingId}/thumb.png`
  await storage.put(renderKey, full, 'image/png')
  await storage.put(thumbKey, thumb, 'image/png')
  await query(`update paintings set render_key = $2, thumb_key = $3 where id = $1`, [paintingId, renderKey, thumbKey])
}

interface PaintingBatchRow {
  data: Buffer
  recipes: Record<string, Recipe>
}

async function paintingBatches(
  paintingId: string,
  bounds: { w: number; h: number },
  client?: PoolClient,
) {
  const sql = 'select data, recipes from painting_strokes where painting_id = $1 order by seq'
  const rows = client
    ? (await client.query<PaintingBatchRow>(sql, [paintingId])).rows
    : await query<PaintingBatchRow>(sql, [paintingId])
  return rows.map((row) => ({ strokes: decodeStrokes(row.data, bounds), recipes: row.recipes }))
}

export async function handleAppraisePainting(paintingId: string): Promise<void> {
  const row = await queryOne<{ canvas_id: keyof typeof CANVASES; status: string; origin: string; render_key: string | null; thumb_key: string | null }>(
    'select canvas_id, status, origin, render_key, thumb_key from paintings where id = $1',
    [paintingId],
  )
  if (!row || row.status !== 'appraising' || row.origin !== 'member') return

  const canvas = CANVASES[row.canvas_id]
  const batches = await paintingBatches(paintingId, canvas)
  const { painting, strokeHash } = appraisalInput(row.canvas_id, batches)
  let fingerprint!: ReturnType<typeof gridFingerprint>
  const appraisal = appraise(painting, { onGrid: (grid) => { fingerprint = gridFingerprint(grid) } })
  if (!row.render_key || !row.thumb_key) await renderPainting(paintingId, canvas, batches)

  await transaction(async (client) => {
    // Serialise the comparison and write so two appraisals cannot both miss each other.
    await client.query("select pg_advisory_xact_lock(hashtext('appraise-painting'))")
    const { rows } = await client.query<{ id: string; canvas_id: keyof typeof CANVASES; exact: boolean }>(
      `with own as (
         select earlier.id from paintings earlier join paintings current on current.id = $1
          where earlier.painter_id = current.painter_id and earlier.id <> $1
            and earlier.status in ('signed', 'listed', 'sold')
          order by earlier.signed_at desc nulls last, earlier.id
          limit 100
       ), candidates as (
         select id from own
         union
         select painting_id from auction_lots where opens_at > now() - interval '90 days' and painting_id <> $1
       )
       select p.id, p.canvas_id, coalesce(p.stroke_hash = $2, false) as exact
         from candidates c join paintings p on p.id = c.id
        where p.stroke_hash = $2 or bit_count(p.dhash::bit(64) # $3::bigint::bit(64)) <= 6`,
      [paintingId, strokeHash, fingerprint.dhash.toString()],
    )
    let sim = 1
    if (rows.some((candidate) => candidate.exact)) {
      sim = 0
    } else {
      let matches = 0
      for (const candidate of rows) {
        const size = CANVASES[candidate.canvas_id]
        const batches = await paintingBatches(candidate.id, size, client)
        if (batches.length === 0) continue
        analyze(appraisalInput(candidate.canvas_id, batches).painting, {
          onGrid: (grid) => {
            if (hueDistance(fingerprint.histogram, gridFingerprint(grid).histogram) < 0.15) matches++
          },
        })
        if (matches === 2) break
      }
      if (matches > 0) sim = matches === 1 ? 0.5 : 0.25
    }

    appraisal.q *= sim
    appraisal.qSpec *= sim
    appraisal.a0 = appraisalOf(appraisal.q, appraisal.mEff, row.canvas_id)
    appraisal.listable = appraisal.q >= LISTING_FLOOR_Q
    await client.query(
      `update paintings
          set status = 'signed', algo_version = $2, features = $3::jsonb, quality = $4, appraisal = $5,
              dhash = $6, stroke_hash = $7
        where id = $1 and status = 'appraising'`,
      [paintingId, ALGO_VERSION, JSON.stringify(toStoredFeatures(appraisal, fingerprint.tone)), appraisal.q,
        appraisal.a0, fingerprint.dhash.toString(), strokeHash],
    )
  })
}

export async function handleSealEpoch(): Promise<void> {
  const epoch = await sealEpoch()
  if (epoch) {
    console.log(`[worker] sealed epoch ${epoch.id} over ${epoch.display_count} displays`)
  }
}

export async function handleNotifyFollowers(artistId: string): Promise<void> {
  const artist = await queryOne<{ display_name: string; slug: string }>(
    `select display_name, slug from artists where id = $1 and status = 'live'`,
    [artistId],
  )
  if (!artist) return

  const followers = await confirmedFollowers(artistId)
  const mailer = getMailer()

  for (const follower of followers) {
    const message = newWorkNotice(artist.display_name, artist.slug, follower.unsubscribe_token)
    await mailer.send({ to: follower.email, ...message })
  }
}

const MAIL_PER_DAY = { limit: 10_000, windowSeconds: 24 * 60 * 60 }

export async function handleSendMail(message: Message): Promise<void> {
  if (typeof message.to !== 'string' || typeof message.subject !== 'string' || typeof message.body !== 'string') {
    throw new Error('Invalid send_mail payload')
  }
  const today = await hit('mail-sent:day', MAIL_PER_DAY)
  if (!today.allowed) {
    console.error(`[worker] daily email cap of ${MAIL_PER_DAY.limit} reached; holding mail for ${today.retryAfterSeconds}s`)
    throw new Deferred(today.retryAfterSeconds, 'daily email cap reached')
  }
  await deliverMail(message)
}

export async function handleRetention(): Promise<void> {
  const result = await runRetention()
  console.log(
    `[worker] retention removed ${result.tokens} token(s), ${result.members} idle account(s), ` +
      `${result.bugReports} resolved bug report(s)`,
  )
}

export async function runJob(job: Job): Promise<void> {
  const payload = job.payload as { assetId?: string; artistId?: string; paintingId?: string; lotId?: string }

  switch (job.kind) {
    case 'derivatives':
      if (payload.assetId) await handleDerivatives(payload.assetId)
      return
    case 'render_display':
      if (payload.artistId) await handleRenderDisplay(payload.artistId)
      return
    case 'seal_epoch':
      await handleSealEpoch()
      return
    case 'notify_followers':
      if (payload.artistId) await handleNotifyFollowers(payload.artistId)
      return
    case 'send_mail':
      await handleSendMail(job.payload as unknown as Message)
      return
    case 'appraise_painting':
      if (payload.paintingId) await handleAppraisePainting(payload.paintingId)
      return
    case 'render_painting':
      if (payload.paintingId) await handleRenderPainting(payload.paintingId)
      return
    case 'retention':
      await handleRetention()
      return
    case 'close_auction':
      if (payload.lotId) await closeLot(payload.lotId)
      return
    default:
      throw new Error(`Unknown job kind: ${job.kind}`)
  }
}

export async function repairUnframed(): Promise<number> {
  const rows = await query<{ artist_id: string }>(
    `select distinct p.artist_id
       from pieces p
       join assets a on a.id = p.asset_id
      where (p.flattened_key is null or p.flattened_version <> $1
             or p.sketch_key is null or p.sketch_version <> $2)
        and a.status = 'ready'
        -- enqueue does not deduplicate: skip artists already queued, and give a failing render a day's rest.
        and not exists (
          select 1 from jobs j
           where j.kind = 'render_display' and j.payload->>'artistId' = p.artist_id::text
             and (j.status in ('pending', 'running')
                  or (j.status = 'failed' and j.run_after > now() - interval '1 day')))`,
    [FRAME_VERSION, SKETCH_VERSION],
  )
  for (const row of rows) await enqueue('render_display', { artistId: row.artist_id })
  return rows.length
}
