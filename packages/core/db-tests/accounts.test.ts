import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { after, test } from 'node:test'
import { closePool, query, queryOne } from '../src/infra/db.ts'
import type { Message } from '../src/infra/mail.ts'
import { Deferred, fail } from '../src/infra/jobs.ts'
import { handleSendMail } from '../src/handlers.ts'
import {
  changePassword,
  confirmEmailChange,
  hashToken,
  memberForSession,
  memberJson,
  requestEmailChange,
  requestPasswordReset,
  resendVerification,
  resetPassword,
  signIn,
  signUp,
  verifyEmail,
} from '../src/domain/members.ts'

after(() => closePool())

const PASSWORD = 'Quiet-heron-31-lamps'
const NEW_PASSWORD = 'Amber-kettle-77'

function email(): string {
  return `account-${randomBytes(6).toString('hex')}@example.test`
}

async function started(address = email(), options = { adult: true, news: false }) {
  const result = await signUp(address, PASSWORD, options)
  assert.ok('token' in result, `sign-up failed: ${JSON.stringify(result)}`)
  return result
}

async function mailTo(address: string): Promise<Message> {
  const row = await queryOne<{ payload: Message }>(
    `select payload from jobs
      where kind = 'send_mail' and payload->>'to' = $1
      order by id desc
      limit 1`,
    [address],
  )
  assert.ok(row, `no mail queued for ${address}`)
  return row.payload
}

function mailToken(message: Message): string {
  const match = /[?&]token=([A-Za-z0-9_-]+)/.exec(message.body)
  assert.ok(match, `no token in mail: ${message.subject}`)
  return match[1]
}

async function verifyAddress(address: string): Promise<void> {
  assert.equal(await verifyEmail(mailToken(await mailTo(address))), 'ok')
}

test('sign-up refuses an account unless adult === true and rejects common passwords', async () => {
  const address = email()
  assert.deepEqual(await signUp(address, PASSWORD, { adult: false, news: true }), { error: 'age' })
  assert.equal((await query(`select 1 from members where email = $1`, [address])).length, 0)

  assert.deepEqual(await signUp(email(), 'password', { adult: true }), { error: 'weak_password' })
})

test('sign-up confirms the age, records news consent and queues the verification email', async () => {
  const address = email()
  const { member } = await started(address, { adult: true, news: true })

  const row = await queryOne<{
    adult: boolean
    news: boolean
    verified: boolean
    unsubscribe_token: string
  }>(
    `select adult_confirmed_at is not null as adult,
            news_opt_in as news,
            email_verified_at is not null as verified,
            unsubscribe_token
       from members where id = $1`,
    [member.id],
  )
  assert.deepEqual(
    { adult: row?.adult, news: row?.news, verified: row?.verified },
    { adult: true, news: true, verified: false },
  )
  assert.match(row?.unsubscribe_token ?? '', /^[A-Za-z0-9_-]{32}$/)

  const consent = await queryOne<{ topic: string; opted_in: boolean; source: string }>(
    `select topic, opted_in, source from member_consents where member_id = $1`,
    [member.id],
  )
  assert.deepEqual(consent, { topic: 'news', opted_in: true, source: 'signup_checkbox' })

  const message = await mailTo(address)
  assert.equal(message.kind, 'transactional')
  assert.match(message.subject, /Confirm your email/)
  assert.match(message.body, /\/account\/verify\?token=/)
})

test('sign-up without the news box leaves news off and writes no consent row', async () => {
  const address = email()
  const { member } = await started(address)
  const row = await queryOne<{ news: boolean }>(`select news_opt_in as news from members where id = $1`, [member.id])
  assert.equal(row?.news, false)
  assert.equal((await query(`select 1 from member_consents where member_id = $1`, [member.id])).length, 0)
})

test('a verification token confirms once, and an old one reports expiry', async () => {
  const address = email()
  await started(address)
  const token = mailToken(await mailTo(address))

  assert.equal(await verifyEmail(token), 'ok')
  assert.equal(await verifyEmail(token), 'invalid')
  const row = await queryOne<{ verified: boolean }>(
    `select email_verified_at is not null as verified from members where email = $1`,
    [address],
  )
  assert.equal(row?.verified, true)

  const expiredAddress = email()
  await started(expiredAddress)
  const expiredToken = mailToken(await mailTo(expiredAddress))
  await query(`update member_tokens set expires_at = now() - interval '1 second' where token_hash = $1`, [
    hashToken(expiredToken),
  ])
  assert.equal(await verifyEmail(expiredToken), 'expired')
})

test('resend verification is limited and refuses an already verified address', async () => {
  const address = email()
  const { member } = await started(address)

  for (let i = 0; i < 3; i++) assert.deepEqual(await resendVerification(member.id), { status: 'sent' })
  const limited = await resendVerification(member.id)
  assert.equal(limited.status, 'limited')
  assert.ok(limited.status === 'limited' && limited.retryAfterSeconds > 0)

  assert.equal(await verifyEmail(mailToken(await mailTo(address))), 'ok')
  assert.deepEqual(await resendVerification(member.id), { status: 'verified' })
})

test('forgot only mails verified addresses, and reset revokes every session', async () => {
  const address = email()
  const first = await started(address)
  await verifyAddress(address)
  const second = await signIn(address, PASSWORD)
  assert.ok(second)
  assert.equal(second.member.memberSince, first.member.memberSince)

  assert.equal(await requestPasswordReset(email()), false)
  const unverified = email()
  await started(unverified)
  assert.equal(await requestPasswordReset(unverified), false)

  assert.equal(await requestPasswordReset(address), true)
  const token = mailToken(await mailTo(address))
  const reset = await resetPassword(token, NEW_PASSWORD)
  assert.ok('token' in reset, `reset failed: ${JSON.stringify(reset)}`)
  assert.equal(reset.member.memberSince, first.member.memberSince)

  assert.equal(await memberForSession(first.token), null)
  assert.equal(await memberForSession(second.token), null)
  assert.ok(await memberForSession(reset.token))
  assert.equal(await signIn(address, PASSWORD), null)
  assert.ok(await signIn(address, NEW_PASSWORD))

  const notice = await mailTo(address)
  assert.match(notice.subject, /password was changed/i)
  assert.deepEqual(await resetPassword(token, 'Velvet-otter-42'), { error: 'invalid' })
})

test('email change confirms the new address and tells the old one', async () => {
  const oldAddress = email()
  const newAddress = email()
  const { member } = await started(oldAddress)
  await verifyAddress(oldAddress)

  assert.equal(await requestEmailChange(member.id, newAddress, 'wrong password'), 'bad_credentials')
  assert.equal(await requestEmailChange(member.id, 'not-an-email', PASSWORD), 'invalid')
  assert.equal(await requestEmailChange(member.id, oldAddress, PASSWORD), 'invalid')
  const other = await started(email())
  assert.equal(await requestEmailChange(member.id, other.member.email, PASSWORD), 'email_taken')

  assert.equal(await requestEmailChange(member.id, newAddress, PASSWORD), 'ok')
  const stillOld = await queryOne<{ email: string }>(`select email from members where id = $1`, [member.id])
  assert.equal(stillOld?.email, oldAddress)

  const token = mailToken(await mailTo(newAddress))
  assert.equal(await confirmEmailChange(token), 'ok')
  assert.equal(await confirmEmailChange(token), 'invalid')

  const changed = await queryOne<{ email: string; verified: boolean }>(
    `select email, email_verified_at is not null as verified from members where id = $1`,
    [member.id],
  )
  assert.deepEqual(changed, { email: newAddress, verified: true })

  const notice = await mailTo(oldAddress)
  assert.match(notice.subject, /email was changed/i)
})

test('changing the password rejects common ones and queues a notice', async () => {
  const address = email()
  const { member, token } = await started(address)

  assert.equal(await changePassword(member.id, token, PASSWORD, 'password'), 'weak_password')
  assert.equal(await changePassword(member.id, token, 'wrong password', NEW_PASSWORD), 'bad_credentials')
  assert.equal(await changePassword(member.id, token, PASSWORD, NEW_PASSWORD), 'ok')

  const notice = await mailTo(address)
  assert.match(notice.subject, /password was changed/i)
})

test('member JSON carries the verification, news and member-since values', async () => {
  const address = email()
  const { member } = await started(address, { adult: true, news: true })
  assert.ok(!Number.isNaN(Date.parse(member.memberSince)))
  assert.deepEqual(memberJson(member), {
    id: member.id,
    email: address,
    emailVerified: false,
    news: true,
    memberSince: member.memberSince,
  })
})

test('a member can ask for five email changes an hour', async () => {
  const { member } = await started(email())
  for (let i = 0; i < 5; i++) assert.equal(await requestEmailChange(member.id, email(), PASSWORD), 'ok')
  assert.equal(await requestEmailChange(member.id, email(), PASSWORD), 'limited')
})

test('past the daily email cap, mail waits without spending an attempt', async () => {
  await query(
    `insert into rate_limits (bucket, window_start, hits) values ('mail-sent:day', now(), 10000)
     on conflict (bucket) do update set window_start = now(), hits = 10000`,
  )
  try {
    await assert.rejects(
      handleSendMail({ to: email(), subject: 'Hello', body: 'Hi', kind: 'transactional' }),
      (error) => error instanceof Deferred && error.seconds > 0,
    )
    const job = await queryOne<{ id: number }>(
      `insert into jobs (kind, payload, status, attempts) values ('send_mail', '{}'::jsonb, 'running', 2) returning id`,
    )
    await fail(job!.id, 2, new Deferred(3600, 'daily email cap reached'))
    const row = await queryOne<{ status: string; attempts: number; later: boolean }>(
      `select status, attempts, run_after > now() + interval '59 minutes' as later from jobs where id = $1`,
      [job!.id],
    )
    assert.deepEqual(row, { status: 'pending', attempts: 1, later: true })
    await query(`delete from jobs where id = $1`, [job!.id])
  } finally {
    await query(`delete from rate_limits where bucket = 'mail-sent:day'`)
  }
})
