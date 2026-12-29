import assert from 'node:assert/strict'
import { test } from 'node:test'
import { PROTOCOL_VERSION, parseClientMessage, parseRoom, parseServerMessage, roomName, validRoomBase } from './protocol.ts'
import { ITEMS } from '../economy/catalog.ts'
import { VISIT_PASS_TTL_MS, signPass, signTicket, verifyPass, verifyTicket, type Ticket } from './ticket.ts'

const SECRET = 'test-secret'
const ticket: Ticket = { pid: 'abcdEFGH1234', name: 'Velvet Easel', room: 'hall-e12', exp: Date.now() + 60_000, member: true }

test('a signed ticket verifies, and any change to it does not', async () => {
  const token = await signTicket(ticket, SECRET)
  assert.deepEqual(await verifyTicket(token, SECRET), { ...ticket, own: [] })
  assert.equal(await verifyTicket(token, 'other-secret'), null)
  const [body, signature] = token.split('.')
  const forged = btoa(JSON.stringify({ ...ticket, name: 'Admin' })).replace(/=+$/, '')
  assert.equal(await verifyTicket(`${forged}.${signature}`, SECRET), null)
  assert.equal(await verifyTicket(`${body}.${signature}x`, SECRET), null)
  assert.equal(await verifyTicket(`${body}`, SECRET), null)
  assert.equal(await verifyTicket(`${token}.extra`, SECRET), null)
})

test('owned catalog ids ride in the ticket, and an old ticket has none', async () => {
  const owned = { ...ticket, own: ['bow:kiki', 'character:otter'] }
  assert.deepEqual(await verifyTicket(await signTicket(owned, SECRET), SECRET), owned)
  assert.deepEqual((await verifyTicket(await signTicket(ticket, SECRET), SECRET))?.own, [])
  // A newer site may own items this room server has never heard of: the visitor still joins.
  const unknown = await signTicket({ ...ticket, own: ['bow:kiki', 'bow:not-real'] } as unknown as Ticket, SECRET)
  assert.deepEqual((await verifyTicket(unknown, SECRET))?.own, ['bow:kiki'])
})

test("a visitor's home room rides in the ticket and reaches the others", async () => {
  const home = { ...ticket, home: 'r-abc12345' }
  assert.equal((await verifyTicket(await signTicket(home, SECRET), SECRET))?.home, 'r-abc12345')
  const both = { ...home, own: ['bow:kiki'] }
  assert.deepEqual(await verifyTicket(await signTicket(both, SECRET), SECRET), both)
  assert.equal(await verifyTicket(await signTicket({ ...ticket, home: 'hall' }, SECRET), SECRET), null)

  const look = { kind: 'bunny', costume: null, bow: null }
  const state = { t: 'state', pid: 'pid-12345678', name: 'Velvet Easel', x: 1, vx: 0, facing: 1, look, sit: false, helm: false, cup: false, seq: 1 }
  const heard = parseServerMessage(JSON.stringify({ ...state, home: 'r-abc12345' }))
  assert.equal(heard?.t === 'state' && heard.home, 'r-abc12345')
  const bad = parseServerMessage(JSON.stringify({ ...state, home: '../admin' }))
  assert.ok(bad?.t === 'state' && !('home' in bad))
})

test('a ticket says whether its visitor is a signed-in member, and only true counts', async () => {
  assert.equal((await verifyTicket(await signTicket(ticket, SECRET), SECRET))?.member, true)
  const guest = { ...ticket, member: undefined }
  assert.equal((await verifyTicket(await signTicket(guest, SECRET), SECRET))?.member, undefined)
  for (const member of [false, 'true', 1]) {
    const forged = await signTicket({ ...ticket, member } as unknown as Ticket, SECRET)
    assert.equal(await verifyTicket(forged, SECRET), null, String(member))
  }
})

test('the verified badge reaches the room, and a room from before it still admits the visitor', async () => {
  const token = await signTicket({ ...ticket, own: ['bow:kiki'], verified: true }, SECRET)
  assert.deepEqual(await verifyTicket(token, SECRET), { ...ticket, own: ['bow:kiki'], verified: true })
  // The signed body has no new field: only an id an older room drops as unknown.
  const body = JSON.parse(atob(token.split('.')[0].replace(/-/g, '+').replace(/_/g, '/')))
  assert.equal('verified' in body, false)
  assert.deepEqual(body.own, ['bow:kiki', 'badge:verified'])
  assert.equal((await verifyTicket(await signTicket(ticket, SECRET), SECRET))?.verified, undefined)

  const look = { kind: 'bunny', costume: null, bow: null }
  const state = { t: 'state', pid: 'pid-12345678', name: 'Velvet Easel', x: 1, vx: 0, facing: 1, look, sit: false, helm: false, cup: false, seq: 1 }
  const heard = parseServerMessage(JSON.stringify({ ...state, verified: true }))
  assert.equal(heard?.t === 'state' && heard.verified, true)
  const fake = parseServerMessage(JSON.stringify({ ...state, verified: 'yes' }))
  assert.ok(fake?.t === 'state' && !('verified' in fake))
})

test('an expired ticket does not verify', async () => {
  const token = await signTicket({ ...ticket, exp: 1000 }, SECRET)
  assert.ok(await verifyTicket(token, SECRET, 999))
  assert.equal(await verifyTicket(token, SECRET, 1000), null)
})

test('a ticket must carry exactly the expected fields', async () => {
  const extra = await signTicket({ ...ticket, admin: true } as unknown as Ticket, SECRET)
  assert.equal(await verifyTicket(extra, SECRET), null)
  const badPid = await signTicket({ ...ticket, pid: 'short' }, SECRET)
  assert.equal(await verifyTicket(badPid, SECRET), null)
})

test('room names are a known base plus an instance', () => {
  assert.deepEqual(parseRoom('hall-e12-s0'), { base: 'hall-e12', instance: 0 })
  assert.deepEqual(parseRoom('atelier-s3'), { base: 'atelier', instance: 3 })
  assert.deepEqual(parseRoom('r-abc12345-s2'), { base: 'r-abc12345', instance: 2 })
  assert.deepEqual(parseRoom('pond-s0'), { base: 'pond', instance: 0 })
  assert.equal(roomName('atelier', 3), 'atelier-s3')
  assert.equal(roomName('r-abc12345', 2), 'r-abc12345-s2')
  for (const bad of ['hall-s0', 'atelier', 'lobby-s0', 'atelier-s100', 'hall-e1-s0/../x', 'r-ABC12345-s0', 'r-abc1234-s0', 'r-abc123456-s0', 'r-abc12345']) assert.equal(parseRoom(bad), null, bad)
})

test('a personal room slug is a valid presence base', () => {
  for (const base of ['hall-e12', 'atelier', 'pond', 'r-abc12345']) assert.equal(validRoomBase(base), true, base)
  for (const base of ['hall', 'r-abc1234', 'r-abc123456', 'r-ABC12345', 'r-abc12345-s0']) assert.equal(validRoomBase(base), false, base)
})

const look = { kind: 'otter', costume: 'cardigan-red', bow: null }

test('state messages are validated and stripped of anything extra', () => {
  const state = { t: 'state', x: 12.5, vx: -3, facing: -1, look, sit: false, helm: true, cup: false, seq: 4 }
  assert.deepEqual(parseClientMessage(JSON.stringify({ ...state, pid: 'someone', name: 'Admin' })), state)
  const { sit: _s, helm: _h, cup: _c, ...older } = state
  assert.deepEqual(parseClientMessage(JSON.stringify(older)), { ...older, sit: false, helm: false, cup: false })
  assert.equal(parseClientMessage(JSON.stringify({ ...state, sit: 'yes' })), null)
  assert.equal(parseClientMessage(JSON.stringify({ ...state, x: Number.MAX_VALUE })), null)
  assert.equal(parseClientMessage(JSON.stringify({ ...state, facing: 0 })), null)
  assert.equal(parseClientMessage(JSON.stringify({ ...state, look: { ...look, kind: 'dog' } })), null)
  assert.equal(parseClientMessage(JSON.stringify({ ...state, look: { ...look, costume: '<b>' } })), null)
  assert.equal(parseClientMessage(JSON.stringify({ ...state, seq: -1 })), null)
})

test('a top travels beside the look, and a look with a fourth field is still turned away', () => {
  const state = { t: 'state', x: 1, vx: 0, facing: 1, look: { kind: 'cat', costume: 'blue-floral', bow: null }, sit: false, helm: false, cup: false, seq: 2 }
  assert.deepEqual(parseClientMessage(JSON.stringify({ ...state, top: 'cardigan-red' })), { ...state, top: 'cardigan-red' })
  assert.deepEqual(parseClientMessage(JSON.stringify({ ...state, top: null })), { ...state, top: null })
  assert.deepEqual(parseClientMessage(JSON.stringify(state)), state)
  assert.equal(parseClientMessage(JSON.stringify({ ...state, top: '<b>' })), null)
  assert.equal(parseClientMessage(JSON.stringify({ ...state, look: { ...state.look, top: 'cardigan-red' } })), null)
})

test('booth props travel with the motion, with room for ones not known yet', () => {
  const state = { t: 'state', x: 1, vx: 0, facing: 1, look: { kind: 'cat', costume: null, bow: null }, sit: false, helm: false, cup: false, seq: 2 }
  for (const props of [0, 5, 0xffff]) assert.deepEqual(parseClientMessage(JSON.stringify({ ...state, d: 0.5, props })), { ...state, d: 0.5, props })
  for (const props of [-1, 1.5, '5', null, 0x10000]) assert.equal(parseClientMessage(JSON.stringify({ ...state, props })), null)
})

test('a jump count and its flip travel with the motion', () => {
  const state = { t: 'state', x: 1, vx: 0, facing: 1, look: { kind: 'cat', costume: null, bow: null }, sit: false, helm: false, cup: false, seq: 2 }
  assert.deepEqual(parseClientMessage(JSON.stringify({ ...state, jump: 4, flip: true })), { ...state, jump: 4, flip: true })
  assert.deepEqual(parseClientMessage(JSON.stringify({ ...state, d: 0.5, jump: 1, flip: false })), { ...state, d: 0.5, jump: 1 })
  for (const jump of [-1, 1.5, 'up', null]) assert.equal(parseClientMessage(JSON.stringify({ ...state, jump })), null)
  assert.equal(parseClientMessage(JSON.stringify({ ...state, jump: 1, flip: 'yes' })), null)
})

test('messages, claims, hello and leave are accepted besides state', () => {
  assert.deepEqual(parseClientMessage('{"t":"say","text":"hello!","seq":1}'), { t: 'say', text: 'hello!', seq: 1 })
  assert.equal(parseClientMessage(JSON.stringify({ t: 'say', text: 'x'.repeat(401), seq: 1 })), null)
  assert.equal(parseClientMessage('{"t":"say","text":7,"seq":1}'), null)
  assert.equal(parseClientMessage('{"t":"emote","e":"wave","seq":1}'), null)
  assert.deepEqual(parseClientMessage('{"t":"hello","v":1,"ticket":"a.b"}'), { t: 'hello', v: 1, ticket: 'a.b' })
  assert.deepEqual(parseClientMessage('{"t":"leave"}'), { t: 'leave' })
  assert.deepEqual(parseClientMessage('{"t":"claim","item":"seat"}'), { t: 'claim', item: 'seat' })
  assert.deepEqual(parseClientMessage('{"t":"claim","item":"pond-spot-2"}'), { t: 'claim', item: 'pond-spot-2' })
  assert.deepEqual(parseClientMessage('{"t":"release","item":"helm-12"}'), { t: 'release', item: 'helm-12' })
  for (const item of ['cup', 'helm-', 'helm-x', 'helm-12345', 'pond-spot-4', '__proto__']) assert.equal(parseClientMessage(JSON.stringify({ t: 'claim', item })), null, item)
  for (const bad of ['', 'nope', '[]', '{"t":"chat","text":"hi"}', 'x'.repeat(2000)]) assert.equal(parseClientMessage(bad), null)
})

test('server messages are checked on the client too', async () => {
  const { parseServerMessage } = await import('./protocol.ts')
  const peer = { pid: 'abcdEFGH1234', name: 'Velvet Easel', x: 1, vx: 0, facing: 1, look, sit: true, helm: false, cup: false, seq: 2 }
  const holds = { seat: 'abcdEFGH1234' }
  assert.deepEqual(parseServerMessage(JSON.stringify({ t: 'welcome', pid: 'abcdEFGH5678', peers: [peer], holds })), { t: 'welcome', pid: 'abcdEFGH5678', peers: [peer], holds })
  assert.equal(parseServerMessage(JSON.stringify({ t: 'welcome', pid: 'abcdEFGH5678', peers: [], holds: { cup: 'abcdEFGH1234' } })), null)
  assert.deepEqual(parseServerMessage('{"t":"held","item":"seat","pid":null}'), { t: 'held', item: 'seat', pid: null })
  assert.deepEqual(parseServerMessage('{"t":"held","item":"helm-3","pid":"abcdEFGH1234"}'), { t: 'held', item: 'helm-3', pid: 'abcdEFGH1234' })
  assert.deepEqual(parseServerMessage(JSON.stringify({ t: 'state', ...peer })), { t: 'state', ...peer })
  assert.equal(parseServerMessage(JSON.stringify({ t: 'state', ...peer, name: '' })), null)
  assert.equal(parseServerMessage(JSON.stringify({ t: 'welcome', pid: 'abcdEFGH5678', peers: [{ ...peer, x: 'far' }] })), null)
  assert.deepEqual(parseServerMessage('{"t":"full"}'), { t: 'full' })
  assert.deepEqual(parseServerMessage('{"t":"leave","pid":"abcdEFGH1234"}'), { t: 'leave', pid: 'abcdEFGH1234' })
  assert.deepEqual(parseServerMessage('{"t":"said","pid":"abcdEFGH1234","text":"hi there"}'), { t: 'said', pid: 'abcdEFGH1234', text: 'hi there' })
  assert.equal(parseServerMessage('{"t":"said","pid":"abcdEFGH1234","text":""}'), null)
  assert.deepEqual(parseServerMessage('{"t":"refused","reason":"contact"}'), { t: 'refused', reason: 'contact' })
  assert.equal(parseServerMessage('{"t":"refused","reason":"because"}'), null)
})

test('depth into a room is carried when sent, and left out when not', () => {
  const state = { t: 'state', x: 1, vx: 0, facing: 1, look, sit: false, helm: false, cup: false, seq: 1 }
  assert.deepEqual(parseClientMessage(JSON.stringify({ ...state, d: 0.42 })), { ...state, d: 0.42 })
  assert.deepEqual(parseClientMessage(JSON.stringify(state)), state)
  assert.equal(parseClientMessage(JSON.stringify({ ...state, d: 1.5 })), null)
  assert.equal(parseClientMessage(JSON.stringify({ ...state, d: -0.1 })), null)
  assert.equal(parseClientMessage(JSON.stringify({ ...state, d: '0.5' })), null)
})

test('a collector with many owned items still fits in a hello', async () => {
  // What the site used to send: everything but props and cleaning, rooms and wallpaper included.
  const own = Object.keys(ITEMS).filter((id) => ITEMS[id].kind !== 'prop' && ITEMS[id].kind !== 'clean')
  const token = await signTicket({ ...ticket, own }, SECRET)
  const hello = JSON.stringify({ t: 'hello', v: PROTOCOL_VERSION, ticket: token })
  assert.ok(hello.length > 1024, 'this test should cover the size that used to be refused')
  assert.deepEqual(parseClientMessage(hello), { t: 'hello', v: PROTOCOL_VERSION, ticket: token })
  assert.deepEqual((await verifyTicket(token, SECRET))?.own, own)
})

test('a ticket may say it is native, and nothing else in that field', async () => {
  const native: Ticket = { ...ticket, kind: 'native' }
  assert.deepEqual(await verifyTicket(await signTicket(native, SECRET), SECRET), { ...native, own: [] })
  const forged = await signTicket({ ...ticket, kind: 'web' } as unknown as Ticket, SECRET)
  assert.equal(await verifyTicket(forged, SECRET), null)
})

test('a visit pass opens its room for a minute, and is never a ticket', async () => {
  const pass = await signPass({ room: 'r-abc12345', exp: Date.now() + VISIT_PASS_TTL_MS }, SECRET)
  assert.equal(await verifyPass(pass, SECRET), 'r-abc12345')
  assert.equal(await verifyPass(pass, 'other-secret'), null)
  assert.equal(await verifyPass(pass, SECRET, Date.now() + VISIT_PASS_TTL_MS + 1), null)
  assert.equal(await verifyPass(`${pass}x`, SECRET), null)
  assert.equal(await verifyPass(await signPass({ room: 'hall', exp: Date.now() + 1000 }, SECRET), SECRET), null)
  // Signed under separate keys: neither stands in for the other.
  assert.equal(await verifyTicket(pass, SECRET), null)
  assert.equal(await verifyPass(await signTicket(ticket, SECRET), SECRET), null)
})

test('asks and answers pass the wire checks', () => {
  assert.deepEqual(parseClientMessage('{"t":"ask","to":"owner-1234","kind":"visit"}'), { t: 'ask', to: 'owner-1234', kind: 'visit' })
  assert.equal(parseClientMessage('{"t":"ask","to":"owner-1234","kind":"steal"}'), null)
  assert.deepEqual(parseClientMessage('{"t":"answer","to":"owner-1234","yes":true}'), { t: 'answer', to: 'owner-1234', yes: true })
  assert.equal(parseClientMessage('{"t":"answer","to":"owner-1234","yes":"yes"}'), null)
  assert.deepEqual(parseServerMessage('{"t":"asked","from":"owner-1234","kind":"visit"}'), { t: 'asked', from: 'owner-1234', kind: 'visit' })
  assert.deepEqual(
    parseServerMessage('{"t":"answered","from":"owner-1234","kind":"visit","yes":true,"home":"r-abc12345","pass":"a.b"}'),
    { t: 'answered', from: 'owner-1234', kind: 'visit', yes: true, home: 'r-abc12345', pass: 'a.b' },
  )
  assert.deepEqual(parseServerMessage('{"t":"answered","from":"owner-1234","kind":"visit","yes":false,"home":"hall"}'), { t: 'answered', from: 'owner-1234', kind: 'visit', yes: false })
})

test('rock, paper, scissors messages parse only in their own shapes', () => {
  assert.deepEqual(parseClientMessage(JSON.stringify({ t: 'rps', act: 'pick', round: 2, choice: 'rock' })), { t: 'rps', act: 'pick', round: 2, choice: 'rock' })
  assert.deepEqual(parseClientMessage(JSON.stringify({ t: 'rps', act: 'again' })), { t: 'rps', act: 'again' })
  assert.equal(parseClientMessage(JSON.stringify({ t: 'rps', act: 'pick', round: 0, choice: 'rock' })), null)
  assert.equal(parseClientMessage(JSON.stringify({ t: 'rps', act: 'pick', round: 1, choice: 'lizard' })), null)
  assert.equal(parseClientMessage(JSON.stringify({ t: 'rps', act: 'win' })), null)
  const result = { t: 'rps', ev: 'result', with: 'pid-12345678', round: 1, you: 'rock', them: 'scissors', outcome: 'win', score: [1, 0], win: 'r.sig' }
  assert.deepEqual(parseServerMessage(JSON.stringify(result)), result)
  assert.equal(parseServerMessage(JSON.stringify({ ...result, outcome: 'maybe' })), null)
  assert.deepEqual(parseServerMessage(JSON.stringify({ t: 'rps', ev: 'end', with: 'pid-12345678', why: 'quit' })), { t: 'rps', ev: 'end', with: 'pid-12345678', why: 'quit' })
})

test('shoes travel beside the look like a top', () => {
  const state = { t: 'state', x: 1, vx: 0, facing: 1, look: { kind: 'cat', costume: null, bow: null }, shoes: 'cowboy-boots', sit: false, helm: false, cup: false, seq: 2 }
  assert.deepEqual(parseClientMessage(JSON.stringify(state)), state)
  assert.equal(parseClientMessage(JSON.stringify({ ...state, shoes: '<b>' })), null)
})

test('the second floor coordinate is optional, checked like the first, and missing is not 0', () => {
  const state = { t: 'state', x: 1, vx: 0, facing: 1, look: { kind: 'bunny', costume: null, bow: null }, top: null, shoes: null, sit: false, helm: false, cup: false, seq: 1 }
  const read = (over: object) => parseClientMessage(JSON.stringify({ ...state, ...over })) as Record<string, unknown> | null
  assert.equal('y' in read({})!, false)
  const both = read({ y: 84.5, vy: -6.9 })!
  assert.deepEqual([both.y, both.vy], [84.5, -6.9])
  for (const bad of [{ y: 2e5 }, { y: '1' }, { y: null }, { vy: 101 }]) assert.equal(read(bad), null, JSON.stringify(bad))
})
