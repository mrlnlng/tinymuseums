import { claim, complete, closePool, ensureAuctionCloses, ensureRetentionScheduled, fail, purgeRateLimits, requeueStale } from '@tiny/core'
import { purgeRetiredMedia, repairUnframed, runJob } from '@tiny/core/worker'

const IDLE_DELAY_MS = 750
const STALE_SWEEP_MS = 60_000
const FRAME_REPAIR_MS = 30_000
const RETENTION_CHECK_MS = 60 * 60 * 1000

let running = true

async function sweepStale(): Promise<void> {
  try {
    const recovered = await requeueStale()
    if (recovered > 0) console.log(`[worker] requeued ${recovered} stale job(s)`)
    await purgeRateLimits()
  } catch (error) {
    console.error('[worker] stale sweep failed', error)
  }
}

async function scheduleRetention(): Promise<void> {
  try {
    if (await ensureRetentionScheduled()) console.log('[worker] queued the daily retention job')
  } catch (error) {
    console.error('[worker] retention scheduling failed', error)
  }
}

// Re-enqueues closes for open lots past their time whose job was lost (spec 8.2); runs with the stale sweep.
async function sweepAuctions(): Promise<void> {
  try {
    const queued = await ensureAuctionCloses()
    if (queued > 0) console.log(`[worker] queued ${queued} missed auction close(s)`)
  } catch (error) {
    console.error('[worker] auction close sweep failed', error)
  }
}

async function loop(): Promise<void> {
  while (running) {
    let job
    try {
      job = await claim()
    } catch (error) {
      console.error('[worker] could not claim a job', error)
      await sleep(2000)
      continue
    }

    if (!job) {
      await sleep(IDLE_DELAY_MS)
      continue
    }

    const started = Date.now()
    try {
      await runJob(job)
      await complete(job.id)
      console.log(`[worker] ${job.kind} #${job.id} in ${Date.now() - started}ms`)
    } catch (error) {
      console.error(`[worker] ${job.kind} #${job.id} failed`, error)
      await fail(job.id, job.attempts, error)
    }
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function shutdown(): Promise<void> {
  if (!running) return
  running = false
  console.log('\n[worker] stopping')
  await closePool()
  process.exit(0)
}

process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)

console.log('[worker] started')

setInterval(() => void sweepStale(), STALE_SWEEP_MS)
await repairUnframed().then((n) => {
  if (n > 0) console.log(`[worker] requeued frame rendering for ${n} artist(s)`)
})
setInterval(() => void repairUnframed(), FRAME_REPAIR_MS)
setInterval(() => void purgeRetiredMedia().catch((error) => console.error('[worker] retired media purge failed', error)), FRAME_REPAIR_MS)

await scheduleRetention()
setInterval(() => void scheduleRetention(), RETENTION_CHECK_MS)
await sweepAuctions()
setInterval(() => void sweepAuctions(), STALE_SWEEP_MS)

await loop()
