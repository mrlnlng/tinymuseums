import { hashToken, newToken } from './auth.ts'
import { query, queryOne } from '../infra/db.ts'

export type MemberTokenPurpose = 'verify' | 'reset' | 'email_change'
export type MemberTokenError = 'invalid' | 'expired'

const LIFETIME_SECONDS: Record<MemberTokenPurpose, number> = {
  verify: 24 * 60 * 60,
  reset: 60 * 60,
  email_change: 24 * 60 * 60,
}

const TOKEN = /^[A-Za-z0-9_-]{20,128}$/

export function tokenLifetimeSeconds(purpose: MemberTokenPurpose): number {
  return LIFETIME_SECONDS[purpose]
}

export function isMemberToken(token: unknown): token is string {
  return typeof token === 'string' && TOKEN.test(token)
}

export async function issueMemberToken(
  memberId: string,
  purpose: MemberTokenPurpose,
  options: { newEmail?: string } = {},
): Promise<string> {
  const token = newToken()
  await query(`delete from member_tokens where expires_at <= now()`)
  await query(`delete from member_tokens where member_id = $1 and purpose = $2`, [memberId, purpose])
  await query(
    `insert into member_tokens (token_hash, member_id, purpose, new_email, expires_at)
     values ($1, $2, $3, $4, now() + make_interval(secs => $5))`,
    [hashToken(token), memberId, purpose, options.newEmail ?? null, tokenLifetimeSeconds(purpose)],
  )
  return token
}

export interface ConsumedMemberToken {
  memberId: string
  newEmail: string | null
}

export async function consumeMemberToken(
  token: unknown,
  purpose: MemberTokenPurpose,
): Promise<ConsumedMemberToken | MemberTokenError> {
  if (!isMemberToken(token)) return 'invalid'

  const row = await queryOne<{ member_id: string; new_email: string | null }>(
    `update member_tokens set used_at = now()
      where token_hash = $1 and purpose = $2 and used_at is null and expires_at > now()
      returning member_id, new_email`,
    [hashToken(token), purpose],
  )
  if (row) {
    await query(`delete from member_tokens where token_hash = $1`, [hashToken(token)])
    return { memberId: row.member_id, newEmail: row.new_email }
  }

  const expired = await queryOne(
    `select 1 from member_tokens
      where token_hash = $1 and purpose = $2 and used_at is null and expires_at <= now()`,
    [hashToken(token), purpose],
  )
  if (!expired) return 'invalid'
  await query(`delete from member_tokens where token_hash = $1`, [hashToken(token)])
  return 'expired'
}
