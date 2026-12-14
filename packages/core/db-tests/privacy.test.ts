import assert from 'node:assert/strict'
import { createSign, generateKeyPairSync, randomBytes, type KeyObject } from 'node:crypto'
import { after, test } from 'node:test'
import { closePool, query, queryOne } from '../src/infra/db.ts'
import { deleteMember, exportMember, signUp, verifyEmail } from '../src/domain/members.ts'
import { NewsMailRefused, sendMuseumNews, setNews, unsubscribeNews } from '../src/domain/news.ts'
import {
  handleSesEvent,
  recordEmailStatus,
  snsStringToSign,
  type SnsEnvelope,
} from '../src/domain/ses-events.ts'
import { ensureRetentionScheduled, runRetention } from '../src/domain/retention.ts'
import type { Message } from '../src/infra/mail.ts'

after(() => closePool())

const PASSWORD = 'Quiet-heron-31-lamps'
const TOPIC = 'arn:aws:sns:us-east-1:123456789012:tiny-museum-mail'
const CERT_URL = 'https://sns.us-east-1.amazonaws.com/SimpleNotificationService-test.pem'
const POSTAL = '1 Test Street, Testville'

function email(): string {
  return `privacy-${randomBytes(6).toString('hex')}@example.test`
}

async function started(options: { adult: boolean; news?: boolean } = { adult: true, news: false }) {
  const address = email()
  const result = await signUp(address, PASSWORD, options)
  assert.ok('token' in result, `sign-up failed: ${JSON.stringify(result)}`)
  return { address, ...result }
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

async function verifyAddress(address: string): Promise<void> {
  const message = await mailTo(address)
  const match = /[?&]token=([A-Za-z0-9_-]+)/.exec(message.body)
  assert.ok(match, `no token in mail: ${message.subject}`)
  assert.equal(await verifyEmail(match[1]), 'ok')
}

async function consentRows(memberId: string) {
  return query<{ topic: string; opted_in: boolean; source: string }>(
    `select topic, opted_in, source from member_consents where member_id = $1 order by at, id`,
    [memberId],
  )
}

function keys(): { privateKey: KeyObject; publicPem: string } {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
  return { privateKey, publicPem: publicKey.export({ type: 'spki', format: 'pem' }).toString() }
}

function sign(message: SnsEnvelope, privateKey: KeyObject): string {
  const canonical = snsStringToSign(message)
  assert.ok(canonical)
  const signer = createSign(message.SignatureVersion === '1' ? 'RSA-SHA1' : 'RSA-SHA256')
  signer.update(canonical)
  signer.end()
  return signer.sign(privateKey, 'base64')
}

function envelope(message: string, overrides: Partial<SnsEnvelope> = {}): SnsEnvelope {
  return {
    Type: 'Notification',
    MessageId: `message-${randomBytes(4).toString('hex')}`,
    Message: message,
    Timestamp: '2026-12-08T12:00:00.000Z',
    TopicArn: TOPIC,
    SignatureVersion: '2',
    Signature: '',
    SigningCertURL: CERT_URL,
    ...overrides,
  }
}

test('turning news on needs a verified address, and every change leaves a consent row', async () => {
  const { address, member } = await started()

  assert.equal(await setNews(member.id, true), 'unverified')
  const stillOff = await queryOne<{ news: boolean }>(`select news_opt_in as news from members where id = $1`, [member.id])
  assert.equal(stillOff?.news, false)

  await verifyAddress(address)
  assert.equal(await setNews(member.id, true), 'ok')
  const on = await queryOne<{ news: boolean }>(`select news_opt_in as news from members where id = $1`, [member.id])
  assert.equal(on?.news, true)
  assert.deepEqual(await consentRows(member.id), [{ topic: 'news', opted_in: true, source: 'settings' }])

  assert.equal(await setNews(member.id, true), 'ok')
  assert.equal((await consentRows(member.id)).length, 1, 'an unchanged preference writes no extra row')

  assert.equal(await setNews(member.id, false), 'ok')
  assert.deepEqual(await consentRows(member.id), [
    { topic: 'news', opted_in: true, source: 'settings' },
    { topic: 'news', opted_in: false, source: 'settings' },
  ])
})

test('the unsubscribe token turns news off and records unsubscribe_link', async () => {
  const { address, member } = await started()
  await verifyAddress(address)
  assert.equal(await setNews(member.id, true), 'ok')

  const row = await queryOne<{ unsubscribe_token: string }>(
    `select unsubscribe_token from members where id = $1`,
    [member.id],
  )
  assert.ok(row?.unsubscribe_token)
  assert.equal(await unsubscribeNews('not-a-real-token'), false)
  assert.equal(await unsubscribeNews(row.unsubscribe_token), true)

  const after = await queryOne<{ news: boolean }>(`select news_opt_in as news from members where id = $1`, [member.id])
  assert.equal(after?.news, false)
  const consents = await consentRows(member.id)
  assert.deepEqual(consents.at(-1), { topic: 'news', opted_in: false, source: 'unsubscribe_link' })
})

test('news sends only to opted-in verified addresses with no bounce, and needs a postal address', async () => {
  const previous = process.env.MAIL_POSTAL_ADDRESS
  const subject = `Privacy news ${randomBytes(4).toString('hex')}`
  try {
    delete process.env.MAIL_POSTAL_ADDRESS
    await assert.rejects(sendMuseumNews({ subject, body: 'Hello.' }), NewsMailRefused)

    process.env.MAIL_POSTAL_ADDRESS = POSTAL

    const eligible = await started({ adult: true, news: true })
    await verifyAddress(eligible.address)
    const unverified = await started({ adult: true, news: true })
    const bounced = await started({ adult: true, news: true })
    await verifyAddress(bounced.address)
    await recordEmailStatus(bounced.address, 'bounced')
    const optedOut = await started({ adult: true, news: false })
    await verifyAddress(optedOut.address)

    await sendMuseumNews({ subject, body: 'A new artist.\n\nA seasonal event.' })

    const sent = await query<{ to: string; body: string; headers: Record<string, string> }>(
      `select payload->>'to' as to, payload->>'body' as body, payload->'headers' as headers
         from jobs
        where kind = 'send_mail' and payload->>'subject' = $1
        order by id`,
      [subject],
    )
    const recipients = sent.map((row) => row.to)
    assert.ok(recipients.includes(eligible.address))
    assert.equal(recipients.includes(unverified.address), false)
    assert.equal(recipients.includes(bounced.address), false)
    assert.equal(recipients.includes(optedOut.address), false)

    const message = sent.find((row) => row.to === eligible.address)
    assert.ok(message)
    assert.equal(
      message.headers['List-Unsubscribe-Post'],
      'List-Unsubscribe=One-Click',
    )
    assert.match(message.headers['List-Unsubscribe'], /\/account\/unsubscribe\?token=/)
    assert.match(message.body, /asked to hear museum news/)
    assert.match(message.body, /1 Test Street, Testville/)
  } finally {
    if (previous === undefined) delete process.env.MAIL_POSTAL_ADDRESS
    else process.env.MAIL_POSTAL_ADDRESS = previous
  }
})

test('a signed permanent bounce and complaint suppress news with a bounce consent row', async () => {
  const { privateKey, publicPem } = keys()
  const fetchCertificate = async () => publicPem

  const complained = await started({ adult: true, news: true })
  await verifyAddress(complained.address)
  const complaint = envelope(
    JSON.stringify({
      notificationType: 'Complaint',
      complaint: { complainedRecipients: [{ emailAddress: complained.address }] },
      mail: { destination: [complained.address] },
    }),
  )
  complaint.Signature = sign(complaint, privateKey)
  assert.equal(
    await handleSesEvent(complaint, { fetchCertificate, expectedTopicArn: TOPIC }),
    'ok',
  )

  const bounced = await started({ adult: true, news: true })
  await verifyAddress(bounced.address)
  const bounce = envelope(
    JSON.stringify({
      notificationType: 'Bounce',
      bounce: { bounceType: 'Permanent', bouncedRecipients: [{ emailAddress: bounced.address }] },
      mail: { destination: [bounced.address] },
    }),
  )
  bounce.Signature = sign(bounce, privateKey)
  assert.equal(await handleSesEvent(bounce, { fetchCertificate, expectedTopicArn: TOPIC }), 'ok')

  for (const [address, status] of [
    [complained.address, 'complained'],
    [bounced.address, 'bounced'],
  ] as const) {
    const row = await queryOne<{ status: string | null; news: boolean }>(
      `select email_status as status, news_opt_in as news from members where email = $1`,
      [address],
    )
    assert.deepEqual(row, { status, news: false })
    const member = await queryOne<{ id: string }>(`select id from members where email = $1`, [address])
    assert.ok(member)
    assert.deepEqual((await consentRows(member.id)).at(-1), {
      topic: 'news',
      opted_in: false,
      source: 'bounce',
    })
  }

  const transient = await started({ adult: true, news: true })
  await verifyAddress(transient.address)
  const soft = envelope(
    JSON.stringify({
      notificationType: 'Bounce',
      bounce: { bounceType: 'Transient', bouncedRecipients: [{ emailAddress: transient.address }] },
    }),
  )
  soft.Signature = sign(soft, privateKey)
  assert.equal(await handleSesEvent(soft, { fetchCertificate, expectedTopicArn: TOPIC }), 'ok')
  const untouched = await queryOne<{ status: string | null }>(
    `select email_status as status from members where email = $1`,
    [transient.address],
  )
  assert.equal(untouched?.status, null)

  const tampered = envelope(
    JSON.stringify({ notificationType: 'Complaint', complaint: { complainedRecipients: [] } }),
  )
  tampered.Signature = sign(tampered, privateKey)
  tampered.Message = '{}'
  assert.equal(await handleSesEvent(tampered, { fetchCertificate, expectedTopicArn: TOPIC }), 'invalid')
  assert.equal(
    await handleSesEvent(bounce, { fetchCertificate, expectedTopicArn: 'arn:aws:sns:us-east-1:1:other' }),
    'invalid',
  )
})

test('SubscriptionConfirmation is fetched only after the signature verifies', async () => {
  const { privateKey, publicPem } = keys()
  const subscribeUrl = 'https://sns.us-east-1.amazonaws.com/confirm?token=abc'
  const confirmation = envelope('You have chosen to subscribe.', {
    Type: 'SubscriptionConfirmation',
    SubscribeURL: subscribeUrl,
    Token: 'abc',
  })
  confirmation.Signature = sign(confirmation, privateKey)

  const fetched: string[] = []
  assert.equal(
    await handleSesEvent(confirmation, {
      fetchCertificate: async () => publicPem,
      fetchSubscription: async (url) => {
        fetched.push(url)
      },
      expectedTopicArn: TOPIC,
    }),
    'ok',
  )
  assert.deepEqual(fetched, [subscribeUrl])

  const forged = { ...confirmation, Signature: Buffer.from('nope').toString('base64') }
  assert.equal(
    await handleSesEvent(forged, {
      fetchCertificate: async () => publicPem,
      fetchSubscription: async (url) => {
        fetched.push(url)
      },
      expectedTopicArn: TOPIC,
    }),
    'invalid',
  )
  assert.equal(fetched.length, 1, 'a forged confirmation fetches nothing')
})

test('deleting a member queues the last email, removes follows by email and cascades member data', async () => {
  const { address, member } = await started()
  await verifyAddress(address)

  const slug = `artist-${randomBytes(5).toString('hex')}`
  const artist = await queryOne<{ id: string }>(
    `insert into artists (slug, display_name, email, password_hash)
     values ($1, 'Test Artist', $2, 'x')
     returning id`,
    [slug, `${slug}@example.test`],
  )
  assert.ok(artist)
  const other = await queryOne<{ id: string }>(
    `insert into artists (slug, display_name, email, password_hash)
     values ($1, 'Other Artist', $2, 'x')
     returning id`,
    [`other-${slug}`, `other-${slug}@example.test`],
  )
  assert.ok(other)

  await query(
    `insert into follows (artist_id, email, confirm_token, unsubscribe_token)
     values ($1, $2, 'confirm', 'unsubscribe')`,
    [artist.id, address],
  )
  await query(
    `insert into follows (artist_id, email, confirm_token, unsubscribe_token)
     values ($1, $2, 'confirm', 'unsubscribe')`,
    [other.id, 'someone-else@example.test'],
  )
  await query(`insert into member_consents (member_id, topic, opted_in, source) values ($1, 'news', true, 'settings')`, [
    member.id,
  ])

  assert.equal(await deleteMember(member.id, 'wrong password'), false)
  assert.equal(await deleteMember(member.id, PASSWORD), true)

  assert.equal(
    (await query(`select 1 from members where id = $1`, [member.id])).length,
    0,
  )
  assert.equal(
    (await query(`select 1 from member_consents where member_id = $1`, [member.id])).length,
    0,
  )
  assert.equal(
    (await query(`select 1 from follows where email = $1`, [address])).length,
    0,
  )
  assert.equal(
    (await query(`select 1 from follows where email = $1`, ['someone-else@example.test'])).length,
    1,
  )

  const lastMail = await mailTo(address)
  assert.match(lastMail.subject, /account was deleted/i)
  assert.match(lastMail.body, /last email/)
})

test('the export carries every member table, with sessions limited to kind and created', async () => {
  const { address, member } = await started()
  await verifyAddress(address)
  assert.equal(await setNews(member.id, true), 'ok')

  await query(
    `insert into member_slots (member_id, slot, version, doc) values ($1, 'pond', 2, $2::jsonb)`,
    [member.id, JSON.stringify({ kept: 'yes' })],
  )
  await query(`insert into wallets (member_id, balance) values ($1, 42)`, [member.id])
  await query(
    `insert into coin_claims (member_id, claim_key, source, amount) values ($1, 'welcome', 'welcome', 25)`,
    [member.id],
  )
  await query(`insert into wallet_items (member_id, item_id, price) values ($1, 'prop:lamp', 0)`, [member.id])
  await query(`insert into wallet_bait (member_id, bait_id, count) values ($1, 'worm', 3)`, [member.id])
  await query(
    `insert into pond_catches (member_id, species, tier, size_cm, pearls, odds, week)
     values ($1, 'guppy', 'common', 12.5, 4, 0.5, '2026-W49')`,
    [member.id],
  )
  await query(`insert into pond_bucket (member_id, item_id, count) values ($1, 'junk:can', 2)`, [member.id])
  await query(
    `insert into pond_bounty_claims (member_id, day, bounty_id) values ($1, '2026-12-08', 'guppy')`,
    [member.id],
  )
  await query(`insert into pond_special_claims (member_id, day) values ($1, '2026-12-08')`, [member.id])
  await query(
    `insert into member_sessions (token_hash, member_id, kind, expires_at)
     values ($1, $2, 'native', now() + interval '1 day')`,
    [`export-session-${randomBytes(6).toString('hex')}`, member.id],
  )
  const roomSlug = `room-${randomBytes(5).toString('hex')}`
  await query(
    `insert into rooms (slug, theme, kind, owner_member_id, visibility, draft, published)
     values ($1, 'hall', 'personal', $2, 'private', $3::jsonb, $4::jsonb)`,
    [
      roomSlug,
      member.id,
      JSON.stringify([{ spot: 'wall-1', pieceId: 'piece-1' }]),
      JSON.stringify([{ spot: 'wall-1', pieceId: 'piece-1' }]),
    ],
  )

  const exported = await exportMember(member.id)
  assert.equal(exported.profile.emailVerified, true)
  assert.equal(exported.profile.news, true)
  const latestConsent = exported.consents.at(-1)
  assert.equal(latestConsent?.topic, 'news')
  assert.equal(latestConsent?.optedIn, true)
  assert.equal(latestConsent?.source, 'settings')
  assert.equal(exported.slots.pond.version, 2)
  assert.deepEqual(exported.slots.pond.doc, { kept: 'yes' })
  assert.equal(exported.wallet.balance, 42)
  assert.deepEqual(exported.wallet.claims.map((claim) => claim.claim_key), ['welcome'])
  assert.deepEqual(exported.wallet.items.map((item) => item.item_id), ['prop:lamp'])
  assert.deepEqual(exported.wallet.bait, [{ bait_id: 'worm', count: 3 }])
  assert.equal(exported.pond.catches.length, 1)
  assert.deepEqual(exported.pond.bucket, [{ itemId: 'junk:can', variant: 'normal', count: 2 }])
  assert.deepEqual(exported.pond.bountyClaims.map((claim) => claim.bountyId), ['guppy'])
  assert.deepEqual(exported.pond.specialClaims.map((claim) => claim.day), ['2026-12-08'])
  assert.deepEqual(exported.room?.published, [{ spot: 'wall-1', pieceId: 'piece-1' }])
  assert.ok(exported.sessions.every((session) => Object.keys(session).sort().join(',') === 'createdAt,kind'))
  assert.ok(exported.sessions.some((session) => session.kind === 'native'))
})

test('retention removes old idle accounts, spent tokens and old resolved bug reports', async () => {
  const idle = await started()
  await query(
    `update members set created_at = now() - interval '40 days', last_seen_at = now() - interval '40 days' where id = $1`,
    [idle.member.id],
  )
  const hasSlot = await started()
  await query(
    `update members set created_at = now() - interval '40 days', last_seen_at = now() - interval '40 days' where id = $1`,
    [hasSlot.member.id],
  )
  await query(`insert into member_slots (member_id, slot, version, doc) values ($1, 'pond', 1, '{}'::jsonb)`, [
    hasSlot.member.id,
  ])
  const hasCatch = await started()
  await query(
    `update members set created_at = now() - interval '40 days', last_seen_at = now() - interval '40 days' where id = $1`,
    [hasCatch.member.id],
  )
  await query(
    `insert into pond_catches (member_id, species, tier, size_cm, pearls, odds, week)
     values ($1, 'guppy', 'common', 8, 1, 0.5, '2026-W49')`,
    [hasCatch.member.id],
  )
  const returned = await started()
  await query(
    `update members set created_at = now() - interval '40 days',
            last_seen_at = now() - interval '38 days'
      where id = $1`,
    [returned.member.id],
  )
  const verifiedOld = await started()
  await verifyAddress(verifiedOld.address)
  await query(
    `update members set created_at = now() - interval '40 days', last_seen_at = now() - interval '40 days' where id = $1`,
    [verifiedOld.member.id],
  )

  const spent = await started()
  const activeHash = `active-${randomBytes(6).toString('hex')}`
  const expiredHash = `expired-${randomBytes(6).toString('hex')}`
  const usedHash = `used-${randomBytes(6).toString('hex')}`
  await query(
    `insert into member_tokens (token_hash, member_id, purpose, expires_at)
     values ($1, $2, 'verify', now() + interval '1 day')`,
    [activeHash, spent.member.id],
  )
  await query(
    `insert into member_tokens (token_hash, member_id, purpose, expires_at)
     values ($1, $2, 'verify', now() - interval '1 day')`,
    [expiredHash, spent.member.id],
  )
  await query(
    `insert into member_tokens (token_hash, member_id, purpose, expires_at, used_at)
     values ($1, $2, 'reset', now() + interval '1 day', now())`,
    [usedHash, spent.member.id],
  )

  const oldResolved = await queryOne<{ id: string }>(
    `insert into bug_reports (message, page, resolved_at) values ('old', '/', now() - interval '13 months')
     returning id`,
  )
  const recentResolved = await queryOne<{ id: string }>(
    `insert into bug_reports (message, page, resolved_at) values ('recent', '/', now() - interval '1 month')
     returning id`,
  )
  const openOld = await queryOne<{ id: string }>(
    `insert into bug_reports (message, page, created_at) values ('open', '/', now() - interval '13 months')
     returning id`,
  )
  assert.ok(oldResolved && recentResolved && openOld)

  const result = await runRetention()
  assert.ok(result.tokens >= 2)
  assert.ok(result.members >= 1)
  assert.ok(result.bugReports >= 1)

  const exists = async (id: string) =>
    (await query(`select 1 from members where id = $1`, [id])).length === 1
  assert.equal(await exists(idle.member.id), false)
  assert.equal(await exists(hasSlot.member.id), true)
  assert.equal(await exists(hasCatch.member.id), true)
  assert.equal(await exists(returned.member.id), true)
  assert.equal(await exists(verifiedOld.member.id), true)

  const tokens = await query<{ token_hash: string }>(
    `select token_hash from member_tokens where token_hash = any($1::text[])`,
    [[activeHash, expiredHash, usedHash]],
  )
  assert.deepEqual(tokens.map((row) => row.token_hash), [activeHash])

  const reports = await query<{ id: string }>(
    `select id from bug_reports where id = any($1::uuid[])`,
    [[oldResolved.id, recentResolved.id, openOld.id]],
  )
  assert.deepEqual(reports.map((row) => row.id).sort(), [recentResolved.id, openOld.id].sort())

  assert.equal(await ensureRetentionScheduled(), true)
  assert.equal(await ensureRetentionScheduled(), false)
  const queued = await query(`select 1 from jobs where kind = 'retention' and status = 'pending'`)
  assert.equal(queued.length, 1)
})
