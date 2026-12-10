import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { after, test } from 'node:test'
import { closePool, query, queryOne } from '../src/infra/db.ts'
import {
  changePassword,
  deleteMember,
  deleteMemberByCode,
  memberForSession,
  requestDeleteCode,
  requestEmailCode,
  signIn,
  signUp,
  verifyEmailCode,
} from '../src/domain/members.ts'

after(() => closePool())

const PASSWORD = 'correct horse'

function email(): string {
  return `code-${randomBytes(6).toString('hex')}@example.test`
}

interface Mail {
  subject: string
  body: string
}

async function latestMail(address: string): Promise<Mail> {
  const row = await queryOne<Mail>(
    `select payload->>'subject' as subject, payload->>'body' as body
       from jobs
      where kind = 'send_mail' and payload->>'to' = $1
      order by id desc
      limit 1`,
    [address],
  )
  assert.ok(row, `no mail queued for ${address}`)
  return row
}

function codeFrom(mail: Mail): string {
  const match = /(?:^|\n)(\d{6})(?:\n|$)/.exec(mail.body)
  assert.ok(match, `no 6-digit code in mail body: ${mail.body}`)
  return match[1]
}

async function codeCount(address: string): Promise<number> {
  const row = await queryOne<{ n: number }>(
    `select count(*)::int as n from member_email_codes where email = $1`,
    [address],
  )
  return row?.n ?? 0
}

async function memberFromCode(address: string, news = false) {
  await requestEmailCode(address, 'sign_up', { adult: true, news })
  const code = codeFrom(await latestMail(address))
  const result = await verifyEmailCode(address, code)
  assert.ok(!('error' in result), `verify failed: ${JSON.stringify(result)}`)
  return result
}

test('a code request mails members, new adults, and a no-account note to everyone else', async () => {
  const existingAddress = email()
  const existing = await signUp(existingAddress, PASSWORD)
  assert.ok('token' in existing)

  assert.equal(await requestEmailCode(existingAddress, 'sign_in'), 'sent')
  const existingMail = await latestMail(existingAddress)
  assert.equal(existingMail.subject, `Your Tiny Museums code: ${codeFrom(existingMail)}`)
  assert.equal(await codeCount(existingAddress), 1)

  const newAddress = email()
  assert.equal(await requestEmailCode(newAddress, 'sign_up', { adult: true, news: true }), 'sent')
  assert.equal(await codeCount(newAddress), 1)
  const stored = await queryOne<{ adult: boolean; news: boolean }>(
    `select adult, news from member_email_codes where email = $1 and purpose = 'sign_up'`,
    [newAddress],
  )
  assert.deepEqual(stored, { adult: true, news: true })

  const unknown = email()
  assert.equal(await requestEmailCode(unknown, 'sign_in'), 'sent')
  const note = await latestMail(unknown)
  assert.match(note.body, /no Tiny Museums account for this address yet/i)
  assert.doesNotMatch(note.body, /\b\d{6}\b/)
  assert.equal(await codeCount(unknown), 0)
})

test('sign_up without an adult answer is refused before any mail or code', async () => {
  const address = email()
  assert.equal(await requestEmailCode(address, 'sign_up'), 'age')
  assert.equal(await requestEmailCode(address, 'sign_up', { adult: false }), 'age')
  assert.equal(await codeCount(address), 0)
  const queued = await queryOne(`select 1 from jobs where payload->>'to' = $1`, [address])
  assert.equal(queued, null)
})

test('a wrong code reports attemptsLeft, the fifth try kills it, and then it is expired', async () => {
  const address = email()
  await requestEmailCode(address, 'sign_up', { adult: true })
  const real = codeFrom(await latestMail(address))
  const wrong = real === '000000' ? '111111' : '000000'

  for (const attemptsLeft of [4, 3, 2, 1, 0]) {
    assert.deepEqual(await verifyEmailCode(address, wrong), { error: 'wrong_code', attemptsLeft })
  }
  assert.deepEqual(await verifyEmailCode(address, real), { error: 'expired' })
  assert.equal(await codeCount(address), 0)
  assert.equal(await queryOne(`select 1 from members where email = $1`, [address]), null)
})

test('a code lasts ten minutes and an expired one is refused', async () => {
  const address = email()
  await requestEmailCode(address, 'sign_up', { adult: true })
  const code = codeFrom(await latestMail(address))

  const row = await queryOne<{ expiresAt: Date }>(
    `select expires_at as "expiresAt" from member_email_codes where email = $1 and purpose = 'sign_up'`,
    [address],
  )
  assert.ok(row)
  const remaining = row.expiresAt.getTime() - Date.now()
  assert.ok(remaining > 9.5 * 60 * 1000, `expected about 10 minutes, got ${remaining} ms`)
  assert.ok(remaining <= 10 * 60 * 1000 + 5_000, `expected about 10 minutes, got ${remaining} ms`)

  await query(
    `update member_email_codes set expires_at = now() - interval '1 second'
      where email = $1 and purpose = 'sign_up'`,
    [address],
  )
  assert.deepEqual(await verifyEmailCode(address, code), { error: 'expired' })
  assert.equal(await codeCount(address), 0)
})

test('verify creates a passwordless, verified member, records news consent, and later reports created false', async () => {
  const address = email()
  const created = await memberFromCode(address, true)
  assert.equal(created.created, true)
  assert.equal(created.started.member.email, address)
  assert.equal(created.started.member.emailVerified, true)
  assert.equal(created.started.member.news, true)
  assert.ok(await memberForSession(created.started.token))

  const row = await queryOne<{
    password_hash: string | null
    emailVerified: boolean
    adultConfirmed: boolean
    news: boolean
  }>(
    `select password_hash,
            email_verified_at is not null as "emailVerified",
            adult_confirmed_at is not null as "adultConfirmed",
            news_opt_in as news
       from members where id = $1`,
    [created.started.member.id],
  )
  assert.deepEqual(row, { password_hash: null, emailVerified: true, adultConfirmed: true, news: true })

  const consent = await queryOne(
    `select 1 from member_consents
      where member_id = $1 and topic = 'news' and opted_in and source = 'signup_checkbox'`,
    [created.started.member.id],
  )
  assert.ok(consent)

  await requestEmailCode(address, 'sign_in')
  const again = await verifyEmailCode(address, codeFrom(await latestMail(address)))
  assert.ok(!('error' in again))
  assert.equal(again.created, false)
  assert.equal(again.started.member.id, created.started.member.id)
  assert.equal(again.started.member.emailVerified, true)

  // An existing member made by password also becomes verified when a code is used.
  const passwordAddress = email()
  const unsigned = await signUp(passwordAddress, PASSWORD)
  assert.ok('token' in unsigned)
  assert.equal(unsigned.member.emailVerified, false)
  await requestEmailCode(passwordAddress, 'sign_in')
  const verified = await verifyEmailCode(passwordAddress, codeFrom(await latestMail(passwordAddress)))
  assert.ok(!('error' in verified))
  assert.equal(verified.created, false)
  assert.equal(verified.started.member.emailVerified, true)
  const stored = await queryOne<{ verified: boolean }>(
    `select email_verified_at is not null as verified from members where id = $1`,
    [unsigned.member.id],
  )
  assert.equal(stored?.verified, true)
})

test('a new request replaces the outstanding code for that address and purpose', async () => {
  const address = email()
  await requestEmailCode(address, 'sign_up', { adult: true })
  const first = codeFrom(await latestMail(address))

  let second = first
  while (second === first) {
    await requestEmailCode(address, 'sign_up', { adult: true })
    second = codeFrom(await latestMail(address))
  }

  assert.deepEqual(await verifyEmailCode(address, first), { error: 'wrong_code', attemptsLeft: 4 })
  const result = await verifyEmailCode(address, second)
  assert.ok(!('error' in result))
  assert.equal(result.created, true)
  assert.equal(await codeCount(address), 0)
})

test('delete by code spends the code and removes the member; a wrong code changes nothing', async () => {
  const address = email()
  const created = await memberFromCode(address)
  assert.ok(await requestDeleteCode(created.started.member.id))
  const deleteCode = codeFrom(await latestMail(address))
  const wrong = deleteCode === '000000' ? '111111' : '000000'

  assert.equal(await deleteMemberByCode(created.started.member.id, wrong), false)
  assert.ok(await memberForSession(created.started.token))

  assert.equal(await deleteMemberByCode(created.started.member.id, deleteCode), true)
  assert.equal(await queryOne(`select 1 from members where id = $1`, [created.started.member.id]), null)
  assert.equal(await memberForSession(created.started.token), null)
  assert.equal(await deleteMemberByCode(created.started.member.id, deleteCode), false)
})

test('password sign-in and other password routes refuse a null hash without crashing', async () => {
  const address = email()
  const created = await memberFromCode(address)

  assert.equal(await signIn(address, PASSWORD), null)
  assert.equal(await deleteMember(created.started.member.id, PASSWORD), false)
  assert.equal(
    await changePassword(created.started.member.id, created.started.token, PASSWORD, 'another good password'),
    'bad_credentials',
  )
  assert.ok(await memberForSession(created.started.token))
})

test('the twentieth wrong code in a day locks the address: no new codes, a right code refused, the owner warned once', async () => {
  const address = email()
  await memberFromCode(address)

  let wrongs = 0
  while (wrongs < 19) {
    await requestEmailCode(address, 'sign_in')
    const real = codeFrom(await latestMail(address))
    const wrong = real === '000000' ? '111111' : '000000'
    for (let i = 0; i < 5 && wrongs < 19; i += 1, wrongs += 1) {
      const result = await verifyEmailCode(address, wrong)
      assert.equal('error' in result && result.error, 'wrong_code')
    }
  }

  await requestEmailCode(address, 'sign_in')
  const live = codeFrom(await latestMail(address))
  const tripped = await verifyEmailCode(address, live === '000000' ? '111111' : '000000')
  assert.equal('error' in tripped && tripped.error, 'limited')
  assert.match((await latestMail(address)).subject, /trying to sign in/)
  assert.equal(await codeCount(address), 0)

  const refused = await requestEmailCode(address, 'sign_in')
  assert.ok(typeof refused === 'object' && refused.limited > 0)
  const still = await verifyEmailCode(address, live)
  assert.equal('error' in still && still.error, 'limited')
})

test('a stored code is an HMAC bound to the address, not a plain hash of the digits', async () => {
  const address = email()
  await requestEmailCode(address, 'sign_up', { adult: true })
  const code = codeFrom(await latestMail(address))
  const row = await queryOne<{ code_hash: string }>(`select code_hash from member_email_codes where email = $1`, [address])
  const { createHash } = await import('node:crypto')
  assert.notEqual(row?.code_hash, createHash('sha256').update(code).digest('hex'))
})
