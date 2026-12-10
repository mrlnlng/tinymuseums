import { createHmac, randomInt, timingSafeEqual } from 'node:crypto'
import { env } from '../infra/env.ts'
import { query, transaction } from '../infra/db.ts'

/** Passwordless sign-in codes: six random digits, hashed at rest, ten minutes, five wrong tries. */
export const EMAIL_CODE_LENGTH = 6
export const EMAIL_CODE_SECONDS = 10 * 60
export const EMAIL_CODE_MAX_ATTEMPTS = 5

export type EmailCodePurpose = 'sign_in' | 'sign_up' | 'delete'

/** A code made only of crypto randomness; leading zeroes are part of the code. */
export function newEmailCode(): string {
  let code = ''
  for (let index = 0; index < EMAIL_CODE_LENGTH; index += 1) code += String(randomInt(0, 10))
  return code
}

/** The contract says spaces are ignored: the player may type "123 456". */
export function normalizeEmailCode(raw: string): string {
  return raw.replace(/\s+/g, '')
}

export function isEmailCode(code: string): boolean {
  return new RegExp(`^\\d{${EMAIL_CODE_LENGTH}}$`).test(code)
}

// Keyed with the server secret, so a copy of the table alone cannot be searched for the code.
function codeHash(email: string, code: string): string {
  return createHmac('sha256', env.sessionSecret).update(`email-code\n${email}\n${code}`).digest('hex')
}

function sameHash(stored: string, supplied: string): boolean {
  const storedBytes = Buffer.from(stored, 'hex')
  const suppliedBytes = Buffer.from(supplied, 'hex')
  return storedBytes.length === suppliedBytes.length && timingSafeEqual(storedBytes, suppliedBytes)
}

export interface IssueEmailCodeInput {
  email: string
  purpose: EmailCodePurpose
  adult?: boolean
  news?: boolean
}

/** Replaces any outstanding code for this address and purpose. Returns the raw code for the mailer. */
export async function issueEmailCode(input: IssueEmailCodeInput): Promise<string> {
  const code = newEmailCode()
  await query(`delete from member_email_codes where expires_at <= now()`)
  await query(
    `insert into member_email_codes as c (email, purpose, code_hash, adult, news, expires_at)
     values ($1, $2, $3, $4, $5, now() + make_interval(secs => $6))
     on conflict (email, purpose) do update set
       code_hash  = excluded.code_hash,
       adult      = excluded.adult,
       news       = excluded.news,
       attempts   = 0,
       expires_at = excluded.expires_at,
       created_at = now()`,
    [input.email, input.purpose, codeHash(input.email, code), input.adult === true, input.news === true, EMAIL_CODE_SECONDS],
  )
  return code
}

export type ConsumedEmailCode =
  | { ok: true; purpose: EmailCodePurpose; adult: boolean; news: boolean }
  | { ok: false; error: 'wrong_code'; attemptsLeft: number }
  | { ok: false; error: 'expired' }

/**
 * Spends one outstanding code for an address. A wrong code counts against the newest live purpose;
 * the fifth wrong try kills the code, so every later try is `expired`. The comparison is constant-time.
 */
export async function consumeEmailCode(
  email: string,
  rawCode: string,
  purposes: readonly EmailCodePurpose[],
): Promise<ConsumedEmailCode> {
  const supplied = codeHash(email, normalizeEmailCode(rawCode))

  return transaction<ConsumedEmailCode>(async (client) => {
    const { rows } = await client.query<{
      purpose: EmailCodePurpose
      code_hash: string
      attempts: number
      adult: boolean
      news: boolean
      expired: boolean
    }>(
      `select purpose, code_hash, attempts, adult, news, expires_at <= now() as expired
         from member_email_codes
        where email = $1 and purpose = any($2::text[])
        order by created_at desc
        for update`,
      [email, purposes],
    )
    if (rows.length === 0) return { ok: false, error: 'expired' }

    // Compare every row, not just until a match, so a hit and a miss cost the same.
    let matched: (typeof rows)[number] | null = null
    for (const row of rows) {
      const equal = sameHash(row.code_hash, supplied)
      if (equal) matched = row
    }

    if (matched) {
      await client.query(`delete from member_email_codes where email = $1 and purpose = $2`, [
        email,
        matched.purpose,
      ])
      if (matched.expired) return { ok: false, error: 'expired' }
      return { ok: true, purpose: matched.purpose, adult: matched.adult, news: matched.news }
    }

    const live = rows.filter((row) => !row.expired)
    if (live.length === 0) {
      await client.query(`delete from member_email_codes where email = $1 and purpose = any($2::text[])`, [
        email,
        purposes,
      ])
      return { ok: false, error: 'expired' }
    }

    const newest = live[0]
    const attempts = newest.attempts + 1
    if (attempts >= EMAIL_CODE_MAX_ATTEMPTS) {
      await client.query(`delete from member_email_codes where email = $1 and purpose = any($2::text[])`, [
        email,
        purposes,
      ])
      return { ok: false, error: 'wrong_code', attemptsLeft: 0 }
    }

    await client.query(
      `update member_email_codes set attempts = $3 where email = $1 and purpose = $2`,
      [email, newest.purpose, attempts],
    )
    return { ok: false, error: 'wrong_code', attemptsLeft: EMAIL_CODE_MAX_ATTEMPTS - attempts }
  })
}
