import { query, transaction } from '../infra/db.ts'
import { env } from '../infra/env.ts'
import { getMailer, museumNewsMessage, type MuseumNews } from '../infra/mail.ts'

export type SetNewsResult = 'ok' | 'unverified' | 'invalid'

/** Every real preference change leaves a consent row, so the museum can show when and where it happened. */
export async function setNews(memberId: string, on: boolean): Promise<SetNewsResult> {
  return transaction(async (client) => {
    const found = await client.query<{ news: boolean; verified: boolean }>(
      `select news_opt_in as news, email_verified_at is not null as verified
         from members where id = $1
         for update`,
      [memberId],
    )
    const member = found.rows[0]
    if (!member) return 'invalid'
    if (on && !member.verified) return 'unverified'
    if (member.news === on) return 'ok'

    await client.query(`update members set news_opt_in = $2 where id = $1`, [memberId, on])
    await client.query(
      `insert into member_consents (member_id, topic, opted_in, source)
       values ($1, 'news', $2, 'settings')`,
      [memberId, on],
    )
    return 'ok'
  })
}

export async function unsubscribeNews(token: unknown): Promise<boolean> {
  if (typeof token !== 'string' || token.length === 0 || token.length > 128) return false

  return transaction(async (client) => {
    const found = await client.query<{ id: string }>(
      `update members set news_opt_in = false
        where unsubscribe_token = $1
        returning id`,
      [token],
    )
    const member = found.rows[0]
    if (!member) return false

    await client.query(
      `insert into member_consents (member_id, topic, opted_in, source)
       values ($1, 'news', false, 'unsubscribe_link')`,
      [member.id],
    )
    return true
  })
}

export class NewsMailRefused extends Error {}

/**
 * Queues one news email per eligible member. Only confirmed addresses that opted in and have not
 * bounced or complained qualify, at send time. There is no sender UI yet.
 */
export async function sendMuseumNews(news: MuseumNews): Promise<number> {
  if (!env.mailPostalAddress.trim()) {
    throw new NewsMailRefused('MAIL_POSTAL_ADDRESS is required for museum news (CAN-SPAM).')
  }

  const recipients = await query<{ email: string; unsubscribe_token: string }>(
    `select email, unsubscribe_token
       from members
      where news_opt_in
        and email_verified_at is not null
        and email_status is null
        and unsubscribe_token is not null
      order by created_at, id`,
  )

  for (const recipient of recipients) {
    await getMailer().send({
      to: recipient.email,
      ...museumNewsMessage(news, recipient.unsubscribe_token),
    })
  }
  return recipients.length
}
