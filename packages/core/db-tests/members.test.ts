import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import { after, test } from 'node:test'
import { closePool, query, queryOne } from '../src/infra/db.ts'
import {
  changePassword,
  chooseName,
  createNativeCode,
  deleteMember,
  exchangeNativeCode,
  exportMember,
  hashToken,
  memberForSession,
  memberName,
  memberNameSuggestions,
  mergeSlot,
  readSlots,
  rerollName,
  signIn,
  signOut,
  signUp,
  type Started,
} from '../src/domain/members.ts'
import { nameFromSeed } from '../src/presence/names.ts'
import { testFixture } from '../src/slots/test-fixture.ts'
import type { SlotDef } from '../src/slots/index.ts'

after(() => closePool())

const PASSWORD = 'correct horse'
const registry = { [testFixture.name]: testFixture as SlotDef<unknown> }

function email(): string {
  return `db-${randomBytes(6).toString('hex')}@example.test`
}

async function started(address = email(), password = PASSWORD): Promise<Started> {
  const result = await signUp(address, password)
  assert.ok('token' in result, `sign-up failed: ${JSON.stringify(result)}`)
  return result
}

test('concurrent sign-ups for one email, in different case, create one member', async () => {
  const address = email()
  const results = await Promise.all([signUp(address, PASSWORD), signUp(address.toUpperCase(), PASSWORD)])
  assert.equal(results.filter((r) => 'token' in r).length, 1)
  assert.deepEqual(
    results.filter((r) => 'error' in r),
    [{ error: 'email_taken' }],
  )
  const rows = await query(`select 1 from members where email = $1`, [address])
  assert.equal(rows.length, 1)
})

test('sign-up stores only a hash of the session token', async () => {
  const { token, member } = await started()
  const raw = await queryOne(`select 1 from member_sessions where token_hash = $1`, [token])
  const hashed = await queryOne<{ member_id: string }>(
    `select member_id from member_sessions where token_hash = $1`,
    [hashToken(token)],
  )
  assert.equal(raw, null)
  assert.equal(hashed?.member_id, member.id)
})

test('sign-in rejects a wrong password and an unknown email, the latter still paying for a compare', async () => {
  const address = email()
  await started(address)
  assert.equal(await signIn(address, 'wrong password'), null)

  const begun = performance.now()
  assert.equal(await signIn(email(), PASSWORD), null)
  assert.ok(performance.now() - begun > 30, 'unknown email returned without a bcrypt compare')

  const ok = await signIn(` ${address.toUpperCase()} `, PASSWORD)
  assert.ok(ok)
})

test('changing the password keeps the current session and revokes the others', async () => {
  const address = email()
  const first = await started(address)
  const second = await signIn(address, PASSWORD)
  assert.ok(second)

  assert.equal(await changePassword(first.member.id, first.token, 'wrong password', 'new password 1'), 'bad_credentials')
  assert.equal(await changePassword(first.member.id, first.token, PASSWORD, 'new password 1'), 'ok')

  assert.ok(await memberForSession(first.token))
  assert.equal(await memberForSession(second.token), null)
  assert.equal(await signIn(address, PASSWORD), null)
  assert.ok(await signIn(address, 'new password 1'))
})

test('sessions slide when fewer than 90 days remain, and expired ones are rejected', async () => {
  const { token, member } = await started()
  const fresh = await memberForSession(token)
  assert.equal(fresh?.renewed, false)

  await query(
    `update member_sessions set expires_at = now() + interval '10 days' where token_hash = $1`,
    [hashToken(token)],
  )
  await query(`update members set last_seen_at = now() - interval '1 day' where id = $1`, [member.id])
  const slid = await memberForSession(token)
  assert.equal(slid?.renewed, true)
  const daysLeft = (slid!.expiresAt.getTime() - Date.now()) / 86_400_000
  assert.ok(daysLeft > 179 && daysLeft <= 180, `expected ~180 days, got ${daysLeft}`)
  const seen = await queryOne<{ recent: boolean }>(
    `select last_seen_at > now() - interval '1 minute' as recent from members where id = $1`,
    [member.id],
  )
  assert.equal(seen?.recent, true)
  assert.equal((await memberForSession(token))?.renewed, false)

  await query(
    `update member_sessions set expires_at = now() - interval '1 second' where token_hash = $1`,
    [hashToken(token)],
  )
  assert.equal(await memberForSession(token), null)
})

test('the production registry is empty, so every slot is unknown', async () => {
  const { member } = await started()
  assert.deepEqual(await mergeSlot(member.id, 'test-fixture', 2, testFixture.empty()), {
    ok: false,
    error: 'unknown_slot',
  })
})

test('concurrent first merges into a new slot row keep both contributions', async () => {
  const { member } = await started()
  const results = await Promise.all([
    mergeSlot(member.id, 'test-fixture', 2, { best: 5, scores: { hall: 4 }, items: {} }, registry),
    mergeSlot(member.id, 'test-fixture', 2, { best: 9, scores: { cafe: 7 }, items: { coin: { at: 100 } } }, registry),
  ])
  assert.ok(results.every((r) => r.ok))
  const slots = await readSlots(member.id)
  assert.deepEqual(slots['test-fixture'], {
    version: 2,
    doc: { best: 9, scores: { hall: 4, cafe: 7 }, items: { coin: { at: 100 } } },
  })
})

test('merges reject bad input without touching the stored row', async () => {
  const { member } = await started()
  await mergeSlot(member.id, 'test-fixture', 2, { best: 3, scores: {}, items: {} }, registry)

  const tooLarge = { best: 1, scores: {}, items: {}, padding: 'x'.repeat(4096) }
  assert.deepEqual(await mergeSlot(member.id, 'test-fixture', 2, tooLarge, registry), {
    ok: false,
    error: 'too_large',
  })
  assert.deepEqual(await mergeSlot(member.id, 'test-fixture', 3, testFixture.empty(), registry), {
    ok: false,
    error: 'version_ahead',
  })
  assert.deepEqual(await mergeSlot(member.id, 'test-fixture', 2, { best: -1, scores: {}, items: {} }, registry), {
    ok: false,
    error: 'invalid',
  })
  assert.deepEqual((await readSlots(member.id))['test-fixture'].doc, { best: 3, scores: {}, items: {} })
})

test('an old-version incoming doc is migrated before merging', async () => {
  const { member } = await started()
  const result = await mergeSlot(member.id, 'test-fixture', 1, { best: 4, scores: { shop: 2 } }, registry)
  assert.deepEqual(result, { ok: true, version: 2, doc: { best: 4, scores: { shop: 2 }, items: {} } })
})

test('a stored doc that no longer validates is never overwritten', async () => {
  const { member } = await started()
  await query(
    `insert into member_slots (member_id, slot, version, doc) values ($1, 'test-fixture', 2, $2::jsonb)`,
    [member.id, JSON.stringify({ best: 'corrupt' })],
  )
  assert.deepEqual(await mergeSlot(member.id, 'test-fixture', 2, { best: 1, scores: {}, items: {} }, registry), {
    ok: false,
    error: 'invalid',
  })
  assert.deepEqual((await readSlots(member.id))['test-fixture'].doc, { best: 'corrupt' })
})

test('export returns the email and every stored slot, including unregistered ones', async () => {
  const address = email()
  const { member } = await started(address)
  await mergeSlot(member.id, 'test-fixture', 2, { best: 2, scores: {}, items: {} }, registry)
  await query(
    `insert into member_slots (member_id, slot, version, doc) values ($1, 'retired-slot', 1, '{"kept":true}')`,
    [member.id],
  )
  const exported = await exportMember(member.id)
  assert.equal(exported.email, address)
  assert.ok(!Number.isNaN(Date.parse(exported.createdAt)))
  assert.deepEqual(Object.keys(exported.slots).sort(), ['retired-slot', 'test-fixture'])
  assert.deepEqual(exported.slots['retired-slot'].doc, { kept: true })
  assert.ok(!Number.isNaN(Date.parse(exported.slots['test-fixture'].updatedAt)))
  assert.ok(!JSON.stringify(exported).includes('password'))
})

test('existing device-seeded names stay the same and new accounts get stable, available usernames', async () => {
  const { member: old } = await started()
  await query('update members set name_seed = $2 where id = $1', [old.id, 7])
  assert.deepEqual(await memberName(old.id), { name: nameFromSeed(7), chosen: false })

  const [{ member }, { member: other }] = await Promise.all([started(), started()])
  const [first, duplicateRequest, otherName] = await Promise.all([
    memberName(member.id), memberName(member.id), memberName(other.id),
  ])
  assert.match(first?.name ?? '', /^[a-z]+_[a-z]+$/)
  assert.equal(first?.chosen, false)
  assert.deepEqual(duplicateRequest, first)
  assert.notEqual(first?.name, otherName?.name)

  assert.deepEqual(await chooseName(member.id, '  Moss   Painter '), { name: 'Moss Painter', chosen: true })
  assert.deepEqual(await chooseName(member.id, 'Curator'), { ok: false, reason: 'reserved' })
  assert.deepEqual(await chooseName(other.id, 'MOSS PAINTER'), { ok: false, reason: 'taken' })
  assert.deepEqual(await memberName(member.id), { name: 'Moss Painter', chosen: true })
  assert.equal((await exportMember(member.id)).displayName, 'Moss Painter')

  const suggestions = await memberNameSuggestions()
  assert.equal(new Set(suggestions).size, 3)
  assert.deepEqual(await memberName(member.id), { name: 'Moss Painter', chosen: true })
  const [pick, rival] = await Promise.all([chooseName(member.id, suggestions[0]), chooseName(other.id, suggestions[0].toUpperCase())])
  assert.equal([pick, rival].filter((result) => result && 'reason' in result && result.reason === 'taken').length, 1)

  const rerolled = await rerollName(member.id)
  assert.match(rerolled?.name ?? '', /^[a-z]+_[a-z]+$/)
  assert.equal(rerolled?.chosen, false)
  assert.deepEqual(await memberName(member.id), rerolled)
})

test('only the hall owner, with a confirmed email, may use a name kept for the museum', async () => {
  const { member: owner } = await started()
  const { member: other } = await started()
  const previous = process.env.HALL_OWNER_EMAIL
  process.env.HALL_OWNER_EMAIL = owner.email.toUpperCase()
  try {
    const refused = { ok: false, reason: 'reserved' }
    assert.deepEqual(await chooseName(owner.id, 'inspiratiq'), refused)
    await query('update members set email_verified_at = now() where id = any($1)', [[owner.id, other.id]])
    assert.deepEqual(await chooseName(owner.id, 'inspiratiq'), { name: 'inspiratiq', chosen: true })
    assert.deepEqual(await chooseName(other.id, 'inspiratiq'), refused)
  } finally {
    if (previous === undefined) delete process.env.HALL_OWNER_EMAIL
    else process.env.HALL_OWNER_EMAIL = previous
  }
})

test('delete refuses a wrong password, then removes the member with its sessions and slots', async () => {
  const { member, token } = await started()
  await mergeSlot(member.id, 'test-fixture', 2, { best: 1, scores: {}, items: {} }, registry)

  assert.equal(await deleteMember(member.id, 'wrong password'), false)
  assert.ok(await memberForSession(token))

  assert.equal(await deleteMember(member.id, PASSWORD), true)
  assert.equal(await memberForSession(token), null)
  for (const table of ['members', 'member_sessions', 'member_slots']) {
    const column = table === 'members' ? 'id' : 'member_id'
    const rows = await query(`select 1 from ${table} where ${column} = $1`, [member.id])
    assert.equal(rows.length, 0, `${table} still has rows`)
  }
})

// Installed apps (plan 4.2): a one-use code bound to a PKCE challenge, exchanged for a native session.
function pkce(): { verifier: string; challenge: string } {
  const verifier = randomBytes(32).toString('base64url')
  return { verifier, challenge: createHash('sha256').update(verifier).digest('base64url') }
}

test('a native code exchanges once, with its verifier, for a native session only', async () => {
  const web = await started()
  const { verifier, challenge } = pkce()
  const minted = await createNativeCode(web.member.id, challenge)
  assert.ok(minted)
  const app = await exchangeNativeCode(minted.code, verifier)
  assert.ok(app)
  assert.equal(app.member.id, web.member.id)
  assert.notEqual(app.token, web.token)
  // Each token works only in its own place: the app's as a bearer, the browser's as a cookie.
  assert.equal((await memberForSession(app.token, 'native'))?.member.id, web.member.id)
  assert.equal(await memberForSession(app.token, 'web'), null)
  assert.equal(await memberForSession(web.token, 'native'), null)
  assert.equal(await exchangeNativeCode(minted.code, verifier), null, 'a replayed code')
})

test('a wrong verifier spends the code, and malformed challenges and verifiers are refused', async () => {
  const web = await started()
  const { verifier, challenge } = pkce()
  const minted = await createNativeCode(web.member.id, challenge)
  assert.ok(minted)
  assert.equal(await exchangeNativeCode(minted.code, pkce().verifier), null)
  assert.equal(await exchangeNativeCode(minted.code, verifier), null, 'spent by the wrong attempt')
  assert.equal(await createNativeCode(web.member.id, 'short'), null)
  const other = await createNativeCode(web.member.id, challenge)
  assert.ok(other)
  assert.equal(await exchangeNativeCode(other.code, 'bad verifier!'), null)
  assert.ok(await exchangeNativeCode(other.code, verifier), 'a malformed verifier does not spend the code')
})

test('an expired native code is refused', async () => {
  const web = await started()
  const { verifier, challenge } = pkce()
  const minted = await createNativeCode(web.member.id, challenge)
  assert.ok(minted)
  await query(`update member_native_codes set expires_at = now() - interval '1 second' where code_hash = $1`, [hashToken(minted.code)])
  assert.equal(await exchangeNativeCode(minted.code, verifier), null)
})

test('signing the app out, a password change and account deletion each end a native session', async () => {
  const web = await started()
  const native = async () => {
    const { verifier, challenge } = pkce()
    const minted = await createNativeCode(web.member.id, challenge)
    assert.ok(minted)
    const app = await exchangeNativeCode(minted.code, verifier)
    assert.ok(app)
    return app.token
  }
  const signedOut = await native()
  await signOut(signedOut)
  assert.equal(await memberForSession(signedOut, 'native'), null)

  const beforeChange = await native()
  assert.ok(await changePassword(web.member.id, web.token, PASSWORD, 'another good password'))
  assert.equal(await memberForSession(beforeChange, 'native'), null)

  const beforeDelete = await native()
  const { challenge } = pkce()
  const pending = await createNativeCode(web.member.id, challenge)
  assert.ok(pending)
  assert.ok(await deleteMember(web.member.id, 'another good password'))
  assert.equal(await memberForSession(beforeDelete, 'native'), null)
  const left = await queryOne<{ n: number }>(`select count(*)::int as n from member_native_codes where member_id = $1`, [web.member.id])
  assert.equal(left?.n, 0)
})
