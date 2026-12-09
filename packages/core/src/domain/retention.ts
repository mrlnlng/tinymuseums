import { query, transaction } from '../infra/db.ts'

export interface RetentionResult {
  tokens: number
  members: number
  bugReports: number
}

/**
 * Data minimisation rules from the plan. Unverified members are only removed when nothing suggests
 * play: same-day last activity, and no saves or catches. Anything else is left for a human to see.
 */
export async function runRetention(): Promise<RetentionResult> {
  const tokens = await query<{ token_hash: string }>(
    `delete from member_tokens
      where used_at is not null or expires_at <= now()
      returning token_hash`,
  )

  const members = await query<{ id: string }>(
    `delete from members m
      where m.email_verified_at is null
        and m.created_at < now() - interval '30 days'
        and date_trunc('day', m.last_seen_at) = date_trunc('day', m.created_at)
        and not exists (select 1 from member_slots s where s.member_id = m.id)
        and not exists (select 1 from pond_catches c where c.member_id = m.id)
      returning m.id`,
  )

  const bugReports = await query<{ id: string }>(
    `delete from bug_reports
      where resolved_at is not null and resolved_at < now() - interval '12 months'
      returning id`,
  )

  return { tokens: tokens.length, members: members.length, bugReports: bugReports.length }
}

/** One retention job a day, shared by the dev worker and the scheduled lambda. */
export async function ensureRetentionScheduled(): Promise<boolean> {
  return transaction(async (client) => {
    await client.query(`select pg_advisory_xact_lock(hashtext('retention-schedule'))`)
    const existing = await client.query(
      `select 1 from jobs
        where kind = 'retention'
          and (status in ('pending', 'running') or created_at > now() - interval '24 hours')
        limit 1`,
    )
    if (existing.rows.length > 0) return false
    await client.query(`insert into jobs (kind) values ('retention')`)
    return true
  })
}
