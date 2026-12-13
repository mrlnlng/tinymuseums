import type { PoolClient } from 'pg'
import { query, transaction } from '../infra/db.ts'

export const REPORT_THRESHOLD = 3
export const REPORTS_PER_DEVICE_PER_DAY = 10

export interface ReportArtInput {
  paintingId: string
  /** Member id, or device id for guests. */
  reporterKey: string
  deviceKey: string
  ipKey: string
  byOwner: boolean
  /** The owner's last review time; reports before it are ignored. Default: all time. */
  since?: Date
  /** The public report route accepts work from someone else's open room. */
  fromVisitor?: boolean
  memberId?: string
}

export interface ReportArtResult {
  status: 'accepted' | 'duplicate' | 'rate_limited' | 'not_found'
  distinct: number
  thresholdReached: boolean
}

/**
 * Records a report and says whether the painting has reached the auto-hide threshold.
 * distinct = the smallest of distinct reporters, devices and IPs among this painting's
 * reports since `since`, so one person with several accounts on one device or IP counts once.
 */
export async function reportArt(input: ReportArtInput): Promise<ReportArtResult> {
  return transaction(async (client) => {
    await client.query('select pg_advisory_xact_lock(hashtext($1))', [`art-report:${input.paintingId}`])
    await client.query('select pg_advisory_xact_lock(hashtext($1))', [`art-report-device:${input.deviceKey}`])

    const { rows: paintings } = await client.query<{ art_reviewed_at: Date | null; owner_id: string | null }>(
      'select art_reviewed_at, owner_id from paintings where id = $1 for update', [input.paintingId],
    )
    const painting = paintings[0]
    if (!painting) return { status: 'not_found', distinct: 0, thresholdReached: false }

    if (input.fromVisitor && !input.byOwner) {
      const visible = await client.query(
        `select 1 from rooms where kind = 'personal' and visibility = 'open'
          and owner_member_id = $1 and published @> $2::jsonb`,
        [painting.owner_id, JSON.stringify([{ kind: 'painting', ref: `art:${input.paintingId}` }])],
      )
      if (!visible.rowCount || painting.owner_id === input.memberId) {
        return { status: 'not_found', distinct: 0, thresholdReached: false }
      }
    }
    const since = input.since ?? painting.art_reviewed_at ?? new Date(0)
    const existing = await client.query(
      'select 1 from art_reports where painting_id = $1 and reporter_key = $2 and at >= $3',
      [input.paintingId, input.reporterKey, since],
    )
    let status: ReportArtResult['status'] = 'duplicate'
    if (existing.rowCount === 0) {
      const recent = await client.query<{ n: number }>(
        `select count(*)::int as n from art_reports
          where device_key = $1 and at > now() - interval '24 hours'`,
        [input.deviceKey],
      )
      if (recent.rows[0].n >= REPORTS_PER_DEVICE_PER_DAY) {
        status = 'rate_limited'
      } else {
        await client.query(
          `insert into art_reports (painting_id, reporter_key, device_key, ip_key, by_owner, at)
           values ($1, $2, $3, $4, $5, clock_timestamp())
           on conflict (painting_id, reporter_key) do update
             set device_key = excluded.device_key, ip_key = excluded.ip_key, by_owner = excluded.by_owner, at = excluded.at`,
          [input.paintingId, input.reporterKey, input.deviceKey, input.ipKey, input.byOwner],
        )
        status = 'accepted'
      }
    }

    const counts = await client.query<{ distinct_count: number; owner: boolean }>(
      `select least(count(distinct reporter_key), count(distinct device_key), count(distinct ip_key))::int as distinct_count,
              coalesce(bool_or(by_owner), false) as owner
         from art_reports where painting_id = $1 and at >= $2`,
      [input.paintingId, since],
    )
    const { distinct_count: distinct, owner } = counts.rows[0]
    const thresholdReached = distinct >= REPORT_THRESHOLD || owner
    if (thresholdReached) await hidePainting(client, input.paintingId)
    return { status, distinct, thresholdReached }
  })
}

/** Caller holds the painting lock, shared with listing, withdrawing and closing lots. */
async function hidePainting(client: PoolClient, paintingId: string): Promise<void> {
  await client.query(
    `update auction_lots set status = 'withdrawn', closed_at = now()
      where painting_id = $1 and status = 'open'`,
    [paintingId],
  )
  await client.query(
    `update paintings set hidden_at = coalesce(hidden_at, now()),
       status = case when status = 'listed' then 'signed' else status end
     where id = $1`,
    [paintingId],
  )
}

export async function moderateArt(paintingId: string, action: 'hide' | 'restore'): Promise<boolean> {
  return transaction(async (client) => {
    const locked = await client.query('select 1 from paintings where id = $1 for update', [paintingId])
    if (!locked.rowCount) return false
    if (action === 'hide') {
      await hidePainting(client, paintingId)
    } else {
      await client.query('update paintings set hidden_at = null, art_reviewed_at = clock_timestamp() where id = $1', [paintingId])
    }
    return true
  })
}

export async function listArtReports() {
  return query<{
    id: string; title: string | null; hiddenAt: Date | null; lastReportAt: Date | null;
    distinct: number; ownerReported: boolean; thumbKey: string | null;
  }>(
    `select p.id, p.title, p.hidden_at as "hiddenAt", max(r.at) as "lastReportAt",
            least(count(distinct r.reporter_key), count(distinct r.device_key), count(distinct r.ip_key))::int as "distinct",
            coalesce(bool_or(r.by_owner), false) as "ownerReported", p.thumb_key as "thumbKey"
       from paintings p
       left join art_reports r on r.painting_id = p.id and r.at >= coalesce(p.art_reviewed_at, '-infinity')
      where p.hidden_at is not null or r.painting_id is not null
      group by p.id
      order by greatest(p.hidden_at, max(r.at)) desc, p.id`,
  )
}
