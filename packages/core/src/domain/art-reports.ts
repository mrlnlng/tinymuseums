import { transaction } from '../infra/db.ts'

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
}

export interface ReportArtResult {
  status: 'accepted' | 'duplicate' | 'rate_limited'
  distinct: number
  thresholdReached: boolean
}

/**
 * Records a report and says whether the painting has reached the auto-hide threshold.
 * distinct = the smallest of distinct reporters, devices and IPs among this painting's
 * reports since `since`, so one person with several accounts on one device or IP counts once.
 */
export async function reportArt(input: ReportArtInput): Promise<ReportArtResult> {
  const since = input.since ?? new Date(0)
  return transaction(async (client) => {
    await client.query('select pg_advisory_xact_lock(hashtext($1))', [`art-report:${input.paintingId}`])
    await client.query('select pg_advisory_xact_lock(hashtext($1))', [`art-report-device:${input.deviceKey}`])

    const existing = await client.query(
      'select 1 from art_reports where painting_id = $1 and reporter_key = $2',
      [input.paintingId, input.reporterKey],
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
          `insert into art_reports (painting_id, reporter_key, device_key, ip_key, by_owner)
           values ($1, $2, $3, $4, $5)`,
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
    return { status, distinct, thresholdReached: distinct >= REPORT_THRESHOLD || owner }
  })
}
