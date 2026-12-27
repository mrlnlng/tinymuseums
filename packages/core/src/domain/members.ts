import { createHash, createHmac, timingSafeEqual } from 'node:crypto'
import { hashPassword, hashToken, newToken, verifyPassword } from './auth.ts'
import { query, queryOne, transaction } from '../infra/db.ts'
import { blockedFor, hit } from '../infra/rate-limit.ts'
import { env } from '../infra/env.ts'
import {
  accountDeletedMessage,
  emailChangeConfirmation,
  emailChangedMessage,
  emailCodeMessage,
  getMailer,
  sendNow,
  noAccountEmailMessage,
  codeLockedMessage,
  passwordChangedMessage,
  passwordResetMessage,
  verifyEmailMessage,
} from '../infra/mail.ts'
import { consumeMemberToken, issueMemberToken, type MemberTokenError } from './member-tokens.ts'
import {
  consumeEmailCode,
  issueEmailCode,
  type ConsumedEmailCode,
  type EmailCodePurpose,
} from './member-codes.ts'
import { isWeakPassword } from './passwords.ts'
import { checkDisplayName, nameFromSeed, type NameCheck } from '../presence/names.ts'
import { suggestUsernames } from './usernames.ts'
import { SLOTS, docBytes, slotDef, upgrade, type SlotDef } from '../slots/index.ts'
import { listPondPhotos, removePondPhotoFiles } from './pond-photos.ts'
import { exportWallet } from './wallet.ts'

const SESSION_DAYS = 180

// Real bcrypt cost-11 hash: signIn runs the same compare for unknown emails.
const DUMMY_HASH = '$2a$11$1x9yZBLst3sVkTM/tnhhVO4nJG2/S5HWmUpw6wZbgcGqbP3VXgtv.'

export interface Member {
  id: string
  email: string
  emailVerified: boolean
  news: boolean
  /** ISO 8601 date-time of the member's created_at. */
  memberSince: string
}

export interface MemberJson {
  id: string
  email: string
  emailVerified: boolean
  news: boolean
  memberSince: string
}

export function memberJson(member: Member): MemberJson {
  return {
    id: member.id,
    email: member.email,
    emailVerified: member.emailVerified,
    news: member.news,
    memberSince: member.memberSince,
  }
}

export type Started = { member: Member; token: string; expiresAt: Date }

/** Where a session's token travels: the tm_member cookie (web) or a bearer header (an installed app). */
export type SessionKind = 'web' | 'native'

export function canonicalEmail(raw: string): string {
  return raw.trim().toLowerCase()
}

export { hashToken }

function validPassword(password: string): boolean {
  return (
    password.length >= 8 &&
    password.length <= 128 &&
    new TextEncoder().encode(password).length <= 72
  )
}

export function isValidEmail(email: string): boolean {
  return email.length > 0 && email.length <= 254 && email.includes('@')
}

export function validCredentials(email: string, password: string): boolean {
  const canonical = canonicalEmail(email)
  return isValidEmail(canonical) && validPassword(password)
}

/** A member made by email code has no hash; still run a bcrypt compare so the answer costs the same. */
async function passwordMatches(password: string, hash: string | null | undefined): Promise<boolean> {
  return verifyPassword(password, hash ?? DUMMY_HASH)
}

async function purgeExpiredSessions(): Promise<void> {
  await query(`delete from member_sessions where expires_at <= now()`)
}

async function startSession(member: Member, kind: SessionKind = 'web'): Promise<Started> {
  const token = newToken()
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000)
  await query(`insert into member_sessions (token_hash, member_id, expires_at, kind) values ($1, $2, $3, $4)`, [
    hashToken(token),
    member.id,
    expiresAt,
    kind,
  ])
  return { member, token, expiresAt }
}

const NATIVE_CODE_SECONDS = 120
const CHALLENGE = /^[A-Za-z0-9_-]{43}$/ // base64url of a sha256 digest, unpadded
const VERIFIER = /^[A-Za-z0-9._~-]{43,128}$/ // RFC 7636 code_verifier

/**
 * A one-use code for the signed-in member to hand to the installed app (plan 4.2), bound to the app's
 * PKCE challenge. Null when the challenge is malformed.
 */
export async function createNativeCode(memberId: string, challenge: string): Promise<{ code: string; expiresAt: Date } | null> {
  if (!CHALLENGE.test(challenge)) return null
  await query(`delete from member_native_codes where expires_at <= now() - interval '1 day'`)
  const code = newToken()
  const expiresAt = new Date(Date.now() + NATIVE_CODE_SECONDS * 1000)
  await query(
    `insert into member_native_codes (code_hash, member_id, challenge, expires_at) values ($1, $2, $3, $4)`,
    [hashToken(code), memberId, challenge, expiresAt],
  )
  return { code, expiresAt }
}

/**
 * Exchanges a code for a native session. The code is spent by the first attempt, right or wrong, so it
 * can be tried once; an expired, spent or unknown code, or a verifier that does not match its
 * challenge, gives null.
 */
export async function exchangeNativeCode(code: string, verifier: string): Promise<Started | null> {
  if (typeof code !== 'string' || typeof verifier !== 'string' || !VERIFIER.test(verifier)) return null
  const spent = await queryOne<{ member_id: string; challenge: string }>(
    `update member_native_codes set used_at = now()
      where code_hash = $1 and used_at is null and expires_at > now()
      returning member_id, challenge`,
    [hashToken(code)],
  )
  if (!spent) return null
  const expected = Buffer.from(spent.challenge)
  const actual = Buffer.from(createHash('sha256').update(verifier).digest('base64url'))
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null
  const member = await queryOne<{
    id: string
    email: string
    emailVerified: boolean
    news: boolean
    createdAt: Date
  }>(
    `select id, email,
            email_verified_at is not null as "emailVerified",
            news_opt_in as news,
            created_at as "createdAt"
       from members where id = $1`,
    [spent.member_id],
  )
  return member
    ? startSession(
        {
          id: member.id,
          email: member.email,
          emailVerified: member.emailVerified,
          news: member.news,
          memberSince: member.createdAt.toISOString(),
        },
        'native',
      )
    : null
}

export interface SignUpOptions {
  adult: boolean
  news?: boolean
}

export type SignUpError = { error: 'invalid' | 'email_taken' | 'age' | 'weak_password' }

async function queueVerification(memberId: string, email: string): Promise<void> {
  const token = await issueMemberToken(memberId, 'verify')
  await getMailer().send({ to: email, ...verifyEmailMessage(token) })
}

export async function signUp(
  email: string,
  password: string,
  options: SignUpOptions = { adult: true },
): Promise<Started | SignUpError> {
  const canonical = canonicalEmail(email)
  if (!validCredentials(canonical, password)) return { error: 'invalid' }
  if (options.adult !== true) return { error: 'age' }
  if (await isWeakPassword(password)) return { error: 'weak_password' }

  const news = options.news === true
  const row = await transaction(async (client) => {
    const inserted = await client.query<{ id: string; createdAt: Date }>(
      `insert into members (email, password_hash, news_opt_in, unsubscribe_token, adult_confirmed_at)
       values ($1, $2, $3, $4, now())
       on conflict (email) do nothing
       returning id, created_at as "createdAt"`,
      [canonical, await hashPassword(password), news, newToken(24)],
    )
    const member = inserted.rows[0]
    if (!member) return null
    if (news) {
      await client.query(
        `insert into member_consents (member_id, topic, opted_in, source)
         values ($1, 'news', true, 'signup_checkbox')`,
        [member.id],
      )
    }
    return member
  })
  if (!row) return { error: 'email_taken' }

  const member: Member = {
    id: row.id,
    email: canonical,
    emailVerified: false,
    news,
    memberSince: row.createdAt.toISOString(),
  }
  await queueVerification(member.id, member.email)
  await purgeExpiredSessions()
  return startSession(member)
}

export async function signIn(email: string, password: string): Promise<Started | null> {
  const canonical = canonicalEmail(email)
  const member = await queryOne<{
    id: string
    email: string
    password_hash: string | null
    emailVerified: boolean
    news: boolean
    createdAt: Date
  }>(
    `select id, email, password_hash,
            email_verified_at is not null as "emailVerified",
            news_opt_in as news,
            created_at as "createdAt"
       from members where email = $1`,
    [canonical],
  )
  await purgeExpiredSessions()
  const ok = await passwordMatches(password, member?.password_hash)
  if (!member || !member.password_hash || !ok) return null
  return startSession({
    id: member.id,
    email: member.email,
    emailVerified: member.emailVerified,
    news: member.news,
    memberSince: member.createdAt.toISOString(),
  })
}

export async function memberForSession(
  token: string | undefined,
  kind: SessionKind = 'web',
): Promise<{ member: Member; expiresAt: Date; renewed: boolean } | null> {
  if (!token) return null
  // One statement: slide expires_at and last_seen_at together when fewer than 90 days
  // remain. Data-modifying CTEs share one snapshot, so RETURNING carries the slid
  // expiry out and the main select reads the pre-slide values.
  const row = await queryOne<{
    id: string
    email: string
    emailVerified: boolean
    news: boolean
    createdAt: Date
    expiresAt: Date
    renewed: boolean
  }>(
    `with sess as (
       select member_id, expires_at, (expires_at < now() + interval '90 days') as renew
         from member_sessions
        where token_hash = $1 and expires_at > now() and kind = $2
     ), slid as (
       update member_sessions s
          set expires_at = now() + interval '180 days'
         from sess
        where s.token_hash = $1 and sess.renew
        returning s.expires_at
     ), seen as (
       update members m
          set last_seen_at = now()
         from sess
        where m.id = sess.member_id and sess.renew
     )
     select m.id, m.email,
            m.email_verified_at is not null as "emailVerified",
            m.news_opt_in as news,
            m.created_at as "createdAt",
            coalesce((select expires_at from slid), sess.expires_at) as "expiresAt",
            sess.renew as renewed
       from sess
       join members m on m.id = sess.member_id`,
    [hashToken(token), kind],
  )
  if (!row) return null
  return {
    member: {
      id: row.id,
      email: row.email,
      emailVerified: row.emailVerified,
      news: row.news,
      memberSince: row.createdAt.toISOString(),
    },
    expiresAt: row.expiresAt,
    renewed: row.renewed,
  }
}

export async function signOut(token: string): Promise<void> {
  await query(`delete from member_sessions where token_hash = $1`, [hashToken(token)])
}

export type ChangePasswordResult = 'ok' | 'bad_credentials' | 'weak_password'

export async function changePassword(
  memberId: string,
  keepToken: string,
  current: string,
  next: string,
): Promise<ChangePasswordResult> {
  const member = await queryOne<{ email: string; password_hash: string | null }>(
    `select email, password_hash from members where id = $1`,
    [memberId],
  )
  if (!member || !member.password_hash || !(await passwordMatches(current, member.password_hash))) {
    return 'bad_credentials'
  }
  if (!validPassword(next) || (await isWeakPassword(next))) return 'weak_password'

  await transaction(async (client) => {
    await client.query(`update members set password_hash = $1 where id = $2`, [
      await hashPassword(next),
      memberId,
    ])
    await client.query(`delete from member_sessions where member_id = $1 and token_hash <> $2`, [
      memberId,
      hashToken(keepToken),
    ])
  })
  await getMailer().send({ to: member.email, ...passwordChangedMessage() })
  return 'ok'
}

export type ResendVerificationResult =
  | { status: 'sent' }
  | { status: 'verified' }
  | { status: 'invalid' }
  | { status: 'limited'; retryAfterSeconds: number }

export async function resendVerification(memberId: string): Promise<ResendVerificationResult> {
  const member = await queryOne<{ email: string; verified: boolean }>(
    `select email, email_verified_at is not null as verified from members where id = $1`,
    [memberId],
  )
  if (!member) return { status: 'invalid' }
  if (member.verified) return { status: 'verified' }

  const limited = await hit(`member-verify-resend:${memberId}`, { limit: 3, windowSeconds: 15 * 60 })
  if (!limited.allowed) return { status: 'limited', retryAfterSeconds: limited.retryAfterSeconds }

  await queueVerification(memberId, member.email)
  return { status: 'sent' }
}

export async function verifyEmail(token: unknown): Promise<'ok' | MemberTokenError> {
  const consumed = await consumeMemberToken(token, 'verify')
  if (typeof consumed === 'string') return consumed
  const row = await queryOne(
    `update members set email_verified_at = now() where id = $1 returning id`,
    [consumed.memberId],
  )
  return row ? 'ok' : 'invalid'
}

export async function requestPasswordReset(email: string): Promise<boolean> {
  const member = await queryOne<{ id: string; email: string }>(
    `select id, email from members where email = $1 and email_verified_at is not null`,
    [canonicalEmail(email)],
  )
  if (!member) return false

  const token = await issueMemberToken(member.id, 'reset')
  await getMailer().send({ to: member.email, ...passwordResetMessage(token) })
  return true
}

export async function resetPassword(
  token: unknown,
  password: string,
): Promise<Started | { error: 'invalid' | 'expired' | 'weak_password' }> {
  if (!validPassword(password) || (await isWeakPassword(password))) return { error: 'weak_password' }

  const consumed = await consumeMemberToken(token, 'reset')
  if (typeof consumed === 'string') return { error: consumed }

  const member = await queryOne<{
    id: string
    email: string
    emailVerified: boolean
    news: boolean
    createdAt: Date
  }>(
    `select id, email,
            email_verified_at is not null as "emailVerified",
            news_opt_in as news,
            created_at as "createdAt"
       from members where id = $1`,
    [consumed.memberId],
  )
  if (!member) return { error: 'invalid' }

  await transaction(async (client) => {
    await client.query(`update members set password_hash = $1 where id = $2`, [
      await hashPassword(password),
      member.id,
    ])
    await client.query(`delete from member_sessions where member_id = $1`, [member.id])
  })
  const started = await startSession({
    id: member.id,
    email: member.email,
    emailVerified: member.emailVerified,
    news: member.news,
    memberSince: member.createdAt.toISOString(),
  })
  await getMailer().send({ to: member.email, ...passwordChangedMessage() })
  return started
}

export async function requestEmailChange(
  memberId: string,
  email: string,
  password: string,
): Promise<'ok' | 'bad_credentials' | 'invalid' | 'email_taken' | 'limited'> {
  const canonical = canonicalEmail(email)
  if (!isValidEmail(canonical)) return 'invalid'

  const member = await queryOne<{ email: string; password_hash: string | null }>(
    `select email, password_hash from members where id = $1`,
    [memberId],
  )
  if (!member || !member.password_hash || !(await passwordMatches(password, member.password_hash))) {
    return 'bad_credentials'
  }
  if (canonical === member.email) return 'invalid'

  const taken = await queryOne(`select 1 from members where email = $1 and id <> $2`, [canonical, memberId])
  if (taken) return 'email_taken'

  if (!(await hit(`member-email-change:${memberId}`, { limit: 5, windowSeconds: 60 * 60 })).allowed) return 'limited'
  const token = await issueMemberToken(memberId, 'email_change', { newEmail: canonical })
  await getMailer().send({ to: canonical, ...emailChangeConfirmation(token) })
  return 'ok'
}

export async function confirmEmailChange(token: unknown): Promise<'ok' | MemberTokenError> {
  const consumed = await consumeMemberToken(token, 'email_change')
  if (typeof consumed === 'string') return consumed
  if (!consumed.newEmail) return 'invalid'

  const member = await queryOne<{ email: string }>(`select email from members where id = $1`, [
    consumed.memberId,
  ])
  if (!member) return 'invalid'

  try {
    await query(`update members set email = $2, email_verified_at = now() where id = $1`, [
      consumed.memberId,
      consumed.newEmail,
    ])
  } catch (error) {
    if ((error as { code?: string }).code === '23505') return 'invalid'
    throw error
  }

  await getMailer().send({ to: member.email, ...emailChangedMessage() })
  return 'ok'
}

export type SignInCodePurpose = Extract<EmailCodePurpose, 'sign_in' | 'sign_up'>

export type RequestEmailCodeResult = 'sent' | 'age' | { limited: number }

async function sendEmailCode(
  email: string,
  purpose: EmailCodePurpose,
  adult = false,
  news = false,
): Promise<void> {
  const code = await issueEmailCode({ email, purpose, adult, news })
  await sendNow({ to: email, ...emailCodeMessage(code) })
}

/**
 * A code request always answers the same way: a member gets a code, a new adult making an account
 * gets one, and nobody else gets a short note. Callers must not reveal which path ran.
 */
// Wrong sign-in codes per address per day; past this the address takes no codes until the day is up.
const CODE_FAILS = { limit: 20, windowSeconds: 24 * 60 * 60 }

function codeFailBucket(email: string): string {
  return `member-code-fail:${createHmac('sha256', env.sessionSecret).update(email).digest('base64url').slice(0, 22)}`
}

export async function requestEmailCode(
  email: string,
  purpose: SignInCodePurpose,
  options: { adult?: boolean; news?: boolean } = {},
): Promise<RequestEmailCodeResult> {
  if (purpose === 'sign_up' && options.adult !== true) return 'age'

  const canonical = canonicalEmail(email)
  const locked = await blockedFor(codeFailBucket(canonical), CODE_FAILS)
  if (locked) return { limited: locked }
  const member = await queryOne<{ email: string }>(`select email from members where email = $1`, [canonical])
  if (member) {
    await sendEmailCode(canonical, purpose)
    return 'sent'
  }
  if (purpose === 'sign_up') {
    await sendEmailCode(canonical, purpose, true, options.news === true)
    return 'sent'
  }

  await sendNow({ to: canonical, ...noAccountEmailMessage() })
  return 'sent'
}

/** A delete code always goes to the signed-in member's own address; the route never supplies one. */
export async function requestDeleteCode(memberId: string): Promise<boolean> {
  const member = await queryOne<{ email: string }>(`select email from members where id = $1`, [memberId])
  if (!member) return false
  await sendEmailCode(member.email, 'delete')
  return true
}

interface MemberRow {
  id: string
  email: string
  emailVerified: boolean
  news: boolean
  createdAt: Date
}

function toMember(row: MemberRow): Member {
  return {
    id: row.id,
    email: row.email,
    emailVerified: row.emailVerified,
    news: row.news,
    memberSince: row.createdAt.toISOString(),
  }
}

async function findOrCreateCodeMember(
  email: string,
  code: Extract<ConsumedEmailCode, { ok: true }>,
): Promise<{ member: Member; created: boolean }> {
  return transaction(async (client) => {
    const existing = await client.query<MemberRow>(
      `select id, email,
              email_verified_at is not null as "emailVerified",
              news_opt_in as news,
              created_at as "createdAt"
         from members where email = $1
         for update`,
      [email],
    )
    const found = existing.rows[0]
    if (found) {
      if (!found.emailVerified) {
        await client.query(`update members set email_verified_at = now() where id = $1`, [found.id])
      }
      return { member: toMember({ ...found, emailVerified: true }), created: false }
    }

    const inserted = await client.query<{ id: string; email: string; createdAt: Date }>(
      `insert into members (email, password_hash, news_opt_in, unsubscribe_token, adult_confirmed_at, email_verified_at)
       values ($1, null, $2, $3, now(), now())
       on conflict (email) do nothing
       returning id, email, created_at as "createdAt"`,
      [email, code.news, newToken(24)],
    )
    const added = inserted.rows[0]
    if (added) {
      if (code.news) {
        await client.query(
          `insert into member_consents (member_id, topic, opted_in, source)
           values ($1, 'news', true, 'signup_checkbox')`,
          [added.id],
        )
      }
      return {
        member: {
          id: added.id,
          email: added.email,
          emailVerified: true,
          news: code.news,
          memberSince: added.createdAt.toISOString(),
        },
        created: true,
      }
    }

    // Another request made the member while this one was between select and insert.
    const raced = await client.query<MemberRow>(
      `update members set email_verified_at = coalesce(email_verified_at, now())
        where email = $1
        returning id, email, email_verified_at is not null as "emailVerified",
                  news_opt_in as news, created_at as "createdAt"`,
      [email],
    )
    const row = raced.rows[0]
    if (!row) throw new Error(`member ${email} vanished during sign-in`)
    return { member: toMember(row), created: false }
  })
}

export type VerifyEmailCodeResult =
  | { started: Started; created: boolean }
  | { error: 'wrong_code'; attemptsLeft: number }
  | { error: 'expired' }
  | { error: 'limited'; retryAfterSeconds: number }

/** Spends a sign-in/sign-up code, making the member if this is their first one, then starts a session. */
export async function verifyEmailCode(email: string, code: string, kind: SessionKind = 'web'): Promise<VerifyEmailCodeResult> {
  const canonical = canonicalEmail(email)
  const bucket = codeFailBucket(canonical)
  const locked = await blockedFor(bucket, CODE_FAILS)
  if (locked) return { error: 'limited', retryAfterSeconds: locked }
  const consumed = await consumeEmailCode(canonical, code, ['sign_in', 'sign_up'])
  if (!consumed.ok && consumed.error === 'wrong_code') {
    await hit(bucket, CODE_FAILS)
    const lockedNow = await blockedFor(bucket, CODE_FAILS)
    if (lockedNow) {
      // The guess that trips the lock: kill the live code and tell the owner, once per lock.
      await query(`delete from member_email_codes where email = $1 and purpose in ('sign_in', 'sign_up')`, [canonical])
      const member = await queryOne(`select id from members where email = $1`, [canonical])
      if (member) await getMailer().send({ to: canonical, ...codeLockedMessage() })
      return { error: 'limited', retryAfterSeconds: lockedNow }
    }
  }
  if (!consumed.ok) {
    return consumed.error === 'wrong_code'
      ? { error: 'wrong_code', attemptsLeft: consumed.attemptsLeft }
      : { error: 'expired' }
  }

  const { member, created } = await findOrCreateCodeMember(canonical, consumed)
  await purgeExpiredSessions()
  return { started: await startSession(member, kind), created }
}

async function removeMember(memberId: string, email: string): Promise<void> {
  // Queue before the row goes: the address is the only place the confirmation can be sent.
  await getMailer().send({ to: email, ...accountDeletedMessage() })
  await removePondPhotoFiles(memberId)

  await transaction(async (client) => {
    // Artist follows are keyed by email rather than member id.
    await client.query(`delete from follows where email = $1`, [email])
    // Sessions, slots, consents and photo records go with the member via on delete cascade.
    await client.query(`delete from members where id = $1`, [memberId])
  })
}

export async function deleteMember(memberId: string, password: string): Promise<boolean> {
  const member = await queryOne<{ email: string; password_hash: string | null }>(
    `select email, password_hash from members where id = $1`,
    [memberId],
  )
  if (!member || !member.password_hash || !(await passwordMatches(password, member.password_hash))) {
    return false
  }
  await removeMember(memberId, member.email)
  return true
}

/** A member with no password deletes with a `delete` code sent to their own address. */
export async function deleteMemberByCode(memberId: string, code: string): Promise<boolean> {
  const member = await queryOne<{ email: string }>(`select email from members where id = $1`, [memberId])
  if (!member) return false
  const consumed = await consumeEmailCode(member.email, code, ['delete'])
  if (!consumed.ok) return false
  await removeMember(memberId, member.email)
  return true
}

export interface MemberName {
  /** Null when the member has no assigned name. */
  name: string | null
  chosen: boolean
}

export type NameRow = { display_name: string | null; name_seed: number | null; name_is_generated?: boolean }

export const nameOf = (row: NameRow): MemberName => ({
  name: row.display_name ?? (row.name_seed === null ? null : nameFromSeed(row.name_seed)),
  chosen: row.display_name !== null && row.name_is_generated !== true,
})

const NAME_COLUMNS = 'display_name, name_seed, name_is_generated'
const TAKEN_NAMES = 'select lower(display_name) as name from members where lower(display_name) = any($1::text[])'
const LOCK_NAMES = "select pg_advisory_xact_lock(hashtext('member-public-names'))"

async function takenNames(candidates: string[]): Promise<Set<string>> {
  const rows = await query<{ name: string }>(
    TAKEN_NAMES,
    [candidates],
  )
  return new Set(rows.map((row) => row.name))
}

export async function memberNameSuggestions(): Promise<string[]> {
  return suggestUsernames(takenNames, 3)
}

/** Assigns a public name on first use. Device-seeded names remain stable for existing members. */
export async function memberName(memberId: string): Promise<MemberName | null> {
  const row = await queryOne<NameRow>(
    `select ${NAME_COLUMNS} from members where id = $1`,
    [memberId],
  )
  if (!row) return null
  const name = nameOf(row)
  return name.name ? name : assignGeneratedName(memberId, true)
}

export async function chooseName(
  memberId: string,
  raw: string,
): Promise<MemberName | Extract<NameCheck, { ok: false }> | null> {
  const owner = await queryOne(
    `select 1 from members where id = $1 and email = $2 and email_verified_at is not null`,
    [memberId, env.hallOwnerEmail.trim().toLowerCase()],
  )
  const check = checkDisplayName(raw, owner !== null)
  if (!check.ok) return check
  return transaction(async (client) => {
    await client.query(LOCK_NAMES)
    const taken = await client.query('select 1 from members where lower(display_name) = lower($2) and id <> $1 limit 1',
      [memberId, check.name])
    if (taken.rowCount) return { ok: false, reason: 'taken' }
    const { rows: [row] } = await client.query<NameRow>(
      `update members set display_name = $2, name_is_generated = false where id = $1 returning ${NAME_COLUMNS}`,
      [memberId, check.name],
    )
    return row ? nameOf(row) : null
  })
}

function assignGeneratedName(memberId: string, firstNameOnly: boolean): Promise<MemberName | null> {
  return transaction(async (client) => {
    // Keep availability and assignment atomic with other generated and chosen names.
    await client.query(LOCK_NAMES)
    const { rows: [current] } = await client.query<NameRow>(
      `select ${NAME_COLUMNS} from members where id = $1`,
      [memberId],
    )
    if (!current) return null
    const existing = nameOf(current)
    if (firstNameOnly && existing.name) return existing
    const [generated] = await suggestUsernames(async (candidates) => {
      const { rows } = await client.query<{ name: string }>(
        TAKEN_NAMES,
        [candidates],
      )
      return new Set(rows.map((row) => row.name))
    }, 1)
    const { rows: [row] } = await client.query<NameRow>(
      `update members set display_name = $2, name_is_generated = true where id = $1 returning ${NAME_COLUMNS}`,
      [memberId, generated],
    )
    return row ? nameOf(row) : null
  })
}

export function rerollName(memberId: string): Promise<MemberName | null> {
  return assignGeneratedName(memberId, false)
}

export async function readSlots(
  memberId: string,
): Promise<Record<string, { version: number; doc: unknown }>> {
  const rows = await query<{ slot: string; version: number; doc: unknown }>(
    `select slot, version, doc from member_slots where member_id = $1`,
    [memberId],
  )
  const slots: Record<string, { version: number; doc: unknown }> = {}
  for (const row of rows) slots[row.slot] = { version: row.version, doc: row.doc }
  return slots
}

export async function exportMember(memberId: string): Promise<{
  email: string
  displayName: string | null
  createdAt: string
  slots: Record<string, { version: number; doc: unknown; updatedAt: string }>
  profile: {
    id: string
    emailVerified: boolean
    news: boolean
    emailStatus: string | null
    verified: boolean
    adultConfirmedAt: string | null
    lastSeenAt: string
  }
  consents: Array<{ topic: string; optedIn: boolean; source: string; at: string }>
  wallet: Awaited<ReturnType<typeof exportWallet>>
  pond: {
    state: Record<string, unknown> | null
    catches: Array<Record<string, unknown>>
    bucket: Array<{ itemId: string; variant: string; count: number }>
    bountyClaims: Array<{ day: string; bountyId: string; at: string }>
    specialClaims: Array<{ day: string; at: string }>
    photos: Array<{ id: string; url: string; at: string; place: string | null }>
  }
  room: Record<string, unknown> | null
  odyssey: Record<string, unknown> | null
  minigames: Array<Record<string, unknown>>
  sessions: Array<{ kind: string; createdAt: string }>
}> {
  const member = await queryOne<{
    id: string
    email: string
    created_at: Date
    last_seen_at: Date
    display_name: string | null
    name_seed: number | null
    emailVerified: boolean
    news: boolean
    email_status: string | null
    adult_confirmed_at: Date | null
    verified: boolean
  }>(
    `select id, email, created_at, last_seen_at, display_name, name_seed,
            email_verified_at is not null as "emailVerified",
            news_opt_in as news,
            email_status,
            adult_confirmed_at, verified_badge_at is not null as verified
       from members where id = $1`,
    [memberId],
  )
  if (!member) throw new Error(`no member with id ${memberId}`)

  const [slotRows, consentRows, wallet, pondState, catches, bucket, bountyClaims, specialClaims, photos, room, sessions, odyssey, minigames] =
    await Promise.all([
      query<{ slot: string; version: number; doc: unknown; updated_at: Date }>(
        `select slot, version, doc, updated_at from member_slots where member_id = $1`,
        [memberId],
      ),
      query<{ topic: string; opted_in: boolean; source: string; at: Date }>(
        `select topic, opted_in, source, at from member_consents where member_id = $1 order by at, id`,
        [memberId],
      ),
      exportWallet(memberId),
      queryOne<Record<string, unknown>>(
        `select pearls, streak, pity, lucky, chain_level as "chainLevel", chain_pot as "chainPot",
                chain_catch as "chainCatch", wagered_day as "wageredDay",
                wagered_today as "wageredToday", owns_net as "ownsNet",
                last_scoop_at as "lastScoopAt", updated_at as "updatedAt"
           from pond_state where member_id = $1`,
        [memberId],
      ),
      query<Record<string, unknown>>(
        `select id, species, tier, variant, size_cm as "sizeCm", pearls, odds, week, at,
                chained, score, trophy
           from pond_catches where member_id = $1 order by at, id`,
        [memberId],
      ),
      query<{ item_id: string; variant: string; count: number }>(
        `select item_id, variant, count from pond_bucket where member_id = $1 order by item_id, variant`,
        [memberId],
      ),
      query<{ day: string; bounty_id: string; at: Date }>(
        `select day, bounty_id, at from pond_bounty_claims where member_id = $1 order by day, bounty_id`,
        [memberId],
      ),
      query<{ day: string; at: Date }>(
        `select day, at from pond_special_claims where member_id = $1 order by day`,
        [memberId],
      ),
      listPondPhotos(memberId),
      queryOne<Record<string, unknown>>(
        `select slug, theme, visibility, draft, published, published_at as "publishedAt",
                created_at as "createdAt", updated_at as "updatedAt", draft_version as "draftVersion"
           from rooms where owner_member_id = $1 and kind = 'personal'`,
        [memberId],
      ),
      query<{ kind: string; created_at: Date }>(
        `select kind, created_at from member_sessions
          where member_id = $1 and expires_at > now()
          order by created_at, kind`,
        [memberId],
      ),
      queryOne<Record<string, unknown>>(`select points, seconds, at from odyssey_scores where member_id = $1`, [memberId]),
      query<Record<string, unknown>>(`select game, points, at from minigame_scores where member_id = $1 order by game`, [memberId]),
    ])

  const slots: Record<string, { version: number; doc: unknown; updatedAt: string }> = {}
  for (const row of slotRows) {
    slots[row.slot] = { version: row.version, doc: row.doc, updatedAt: row.updated_at.toISOString() }
  }

  return {
    email: member.email,
    displayName: nameOf(member).name,
    createdAt: member.created_at.toISOString(),
    slots,
    profile: {
      id: member.id,
      emailVerified: member.emailVerified,
      news: member.news,
      emailStatus: member.email_status,
      verified: member.verified,
      adultConfirmedAt: member.adult_confirmed_at?.toISOString() ?? null,
      lastSeenAt: member.last_seen_at.toISOString(),
    },
    consents: consentRows.map((row) => ({
      topic: row.topic,
      optedIn: row.opted_in,
      source: row.source,
      at: row.at.toISOString(),
    })),
    wallet,
    pond: {
      state: pondState ? isoDates(pondState) : null,
      catches: catches.map(isoDates),
      bucket: bucket.map((row) => ({ itemId: row.item_id, variant: row.variant, count: row.count })),
      bountyClaims: bountyClaims.map((row) => ({
        day: dayOf(row.day),
        bountyId: row.bounty_id,
        at: row.at.toISOString(),
      })),
      specialClaims: specialClaims.map((row) => ({ day: dayOf(row.day), at: row.at.toISOString() })),
      photos,
    },
    odyssey: odyssey ? isoDates(odyssey) : null,
    minigames: minigames.map(isoDates),
    room: room ? isoDates(room) : null,
    sessions: sessions.map((row) => ({ kind: row.kind, createdAt: row.created_at.toISOString() })),
  }
}

function dayOf(value: Date | string): string {
  return value instanceof Date ? value.toISOString().slice(0, 10) : String(value)
}

function isoDates(row: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(row).map(([key, value]) => [key, value instanceof Date ? value.toISOString() : value]),
  )
}

export type MergeResult =
  | { ok: true; version: number; doc: unknown }
  | { ok: false; error: 'unknown_slot' | 'invalid' | 'too_large' | 'version_ahead' }

export async function mergeSlot(
  memberId: string,
  name: string,
  version: number,
  incoming: unknown,
  registry: Record<string, SlotDef<unknown>> = SLOTS,
): Promise<MergeResult> {
  const def = slotDef(name, registry)
  if (!def) return { ok: false, error: 'unknown_slot' }
  if (version > def.version) return { ok: false, error: 'version_ahead' }
  if (docBytes(incoming) > def.maxBytes) return { ok: false, error: 'too_large' }
  const incomingDoc = upgrade(def, version, incoming)
  if (incomingDoc === null) return { ok: false, error: 'invalid' }

  return transaction<MergeResult>(async (client) => {
    await client.query(
      `insert into member_slots (member_id, slot, version, doc) values ($1, $2, $3, $4::jsonb)
       on conflict (member_id, slot) do nothing`,
      [memberId, name, def.version, JSON.stringify(def.empty())],
    )
    // The row now always exists, so the lock below is real.
    const current = await client.query<{ version: number; doc: unknown }>(
      `select version, doc from member_slots
        where member_id = $1 and slot = $2
        for update`,
      [memberId, name],
    )
    if (!current.rows[0]) return { ok: false, error: 'invalid' }
    const stored = upgrade(def, current.rows[0].version, current.rows[0].doc)
    // A stored doc that no longer upgrades is left untouched; the row is not overwritten.
    if (stored === null) return { ok: false, error: 'invalid' }
    const merged = def.merge(stored, incomingDoc)
    await client.query(
      `update member_slots set version = $3, doc = $4::jsonb, updated_at = now()
        where member_id = $1 and slot = $2`,
      [memberId, name, def.version, JSON.stringify(merged)],
    )
    return { ok: true, version: def.version, doc: merged }
  })
}
