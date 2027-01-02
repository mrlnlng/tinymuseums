import { complete, fail } from '@tiny/core'
import { runJob } from '@tiny/core/worker'

/** Runs a claimed job and records the outcome. Returns whether it succeeded. */
export async function processJob(job: Parameters<typeof runJob>[0]): Promise<boolean> {
  try {
    await runJob(job)
    await complete(job.id)
    return true
  } catch (error) {
    console.error(`[worker] ${job.kind} #${job.id} failed`, error)
    await fail(job.id, job.attempts, error)
    return false
  }
}
