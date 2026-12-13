import type { PoolClient } from 'pg'
import { query, transaction } from './db.ts'

export type JobKind =
  | 'derivatives'
  | 'render_display'
  | 'seal_epoch'
  | 'notify_followers'
  | 'send_mail'
  | 'retention'
  | 'render_painting'
  | 'appraise_painting'
  | 'close_auction'

export interface Job {
  id: number
  kind: JobKind
  payload: Record<string, unknown>
  attempts: number
}

const MAX_ATTEMPTS = 5

/** `runAfter` defaults to now. Pass `client` to enqueue inside the caller's transaction. */
export async function enqueue(
  kind: JobKind,
  payload: Record<string, unknown> = {},
  runAfter?: Date,
  client?: Pick<PoolClient, 'query'>,
): Promise<void> {
  const sql = `insert into jobs (kind, payload, run_after) values ($1, $2::jsonb, coalesce($3::timestamptz, now()))`
  const params = [kind, JSON.stringify(payload), runAfter ? runAfter.toISOString() : null]
  if (client) await client.query(sql, params)
  else await query(sql, params)
}

export async function claim(): Promise<Job | null> {
  return transaction(async (client) => {
    const { rows } = await client.query<Job>(
      `select id, kind, payload, attempts
         from jobs
        where status = 'pending' and run_after <= now()
        order by id
        for update skip locked
        limit 1`,
    )
    const job = rows[0]
    if (!job) return null

    await client.query(
      `update jobs
          set status = 'running', locked_at = now(), attempts = attempts + 1
        where id = $1`,
      [job.id],
    )
    return job
  })
}

export async function complete(id: number): Promise<void> {
  await query(`update jobs set status = 'done', locked_at = null where id = $1`, [id])
}

/** Thrown by a handler that must wait, not fail: the job runs again later without spending an attempt. */
export class Deferred extends Error {
  readonly seconds: number
  constructor(seconds: number, reason: string) {
    super(reason)
    this.seconds = seconds
  }
}

export async function fail(id: number, attempts: number, error: unknown): Promise<void> {
  if (error instanceof Deferred) {
    await query(
      `update jobs
          set status = 'pending', attempts = greatest(attempts - 1, 0), last_error = $2, locked_at = null,
              run_after = now() + ($3 || ' seconds')::interval
        where id = $1`,
      [id, error.message, String(error.seconds)],
    )
    return
  }
  const message = error instanceof Error ? error.message : String(error)
  const exhausted = attempts >= MAX_ATTEMPTS
  const backoffSeconds = Math.min(300, 2 ** attempts * 5)

  await query(
    `with finished as (
       update jobs
          set status = $2, last_error = $3, locked_at = null,
              run_after = now() + ($4 || ' seconds')::interval
        where id = $1
        returning kind, payload, status
     )
     update paintings set status = 'signed'
       from finished
      where finished.kind = 'appraise_painting' and finished.status = 'failed'
        and paintings.id::text = finished.payload->>'paintingId' and paintings.status = 'appraising'`,
    [id, exhausted ? 'failed' : 'pending', message, String(backoffSeconds)],
  )
}

// The threshold must exceed the worker's timeout, or a live job gets run twice.
export async function requeueStale(olderThanMinutes = 3): Promise<number> {
  const rows = await query<{ id: number }>(
    `update jobs
        set status = 'pending', locked_at = null
      where status = 'running'
        and locked_at < now() - ($1 || ' minutes')::interval
      returning id`,
    [String(olderThanMinutes)],
  )
  return rows.length
}
