import { claim, ensureAuctionCloses, ensureRetentionScheduled, purgeRateLimits, requeueStale } from '@tiny/core'
import { purgeRetiredMedia, repairUnframed } from '@tiny/core/worker'
import { processJob } from './process-job.ts'

const TIME_BUDGET_MS = 105_000

export interface DrainResult {
  processed: number
  failed: number
  drained: boolean
}

async function repairFrames(): Promise<void> {
  const artists = await repairUnframed()
  if (artists > 0) {
    console.log(`[worker] requeued frame rendering for ${artists} artist(s)`)
  }
}

export async function handler(): Promise<DrainResult> {
  const deadline = Date.now() + TIME_BUDGET_MS
  let processed = 0
  let failed = 0

  await requeueStale()
  await purgeRateLimits().catch((error) => console.error('[worker] rate limit purge failed', error))
  await purgeRetiredMedia().catch((error) => console.error('[worker] retired media purge failed', error))
  await repairFrames()
  await ensureRetentionScheduled().catch((error) => console.error('[worker] retention scheduling failed', error))
  await ensureAuctionCloses().catch((error) => console.error('[worker] auction close sweep failed', error))

  while (Date.now() < deadline) {
    const job = await claim()
    if (!job) {
      return { processed, failed, drained: true }
    }

    if (await processJob(job)) processed++
    else failed++
  }

  return { processed, failed, drained: false }
}
