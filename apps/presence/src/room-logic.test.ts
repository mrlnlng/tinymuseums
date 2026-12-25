import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseClientMessage, rpsOutcome, signTicket, signWin, verifyTicket, verifyWin, type ClientMessage, type Ticket } from '@tiny/core/presence/wire'
import { ASK_GAP_MS, ASK_WAIT_MS, GHOST_MS, RPS_QUIET_MS, rpsRoundKey, HELLO_TIMEOUT_MS, MAX_WAITING_PER_IP, admitted, farewell, holdsOf, newAttachment, onMessage, peerOf, roomFull, stale, tooManyWaiting, type Attachment } from './room-logic.ts'

const ticket: Ticket = { pid: 'pid-12345678', name: 'Velvet Easel', room: 'hall-e3', exp: Date.now() + 60_000, own: ['bow:kiki'], member: true }
const guestTicket: Ticket = { ...ticket, pid: 'guest-12345678', name: 'Sleepy Teacup', own: [], member: undefined }
const look = { kind: 'cat', costume: null, bow: 'kiki' } as const
const state = (seq: number, x = 1): ClientMessage => ({ t: 'state', x, vx: 0, facing: 1, look, sit: false, helm: false, cup: false, seq })

function joined(now = 0, who: Ticket = ticket): Attachment {
  const attachment = admitted(newAttachment('hall-e3-s1', now), who)
  assert.ok(attachment)
  return attachment as Attachment
}

const other = (pid: string, holds: Attachment['holds'] = []) => ({ ...joined(0, { ...ticket, pid, name: pid }), holds })

test('a ticket admits a socket only to its own room base', () => {
  assert.equal(admitted(newAttachment('hall-e3-s1', 0), null), null)
  assert.equal(admitted(newAttachment('hall-e4-s0', 0), ticket), null)
  assert.equal(admitted(newAttachment('atelier-s0', 0), ticket), null)
  assert.equal(joined().pid, ticket.pid)
  assert.equal(joined().member, true)
  assert.equal(joined(0, guestTicket).member, undefined)
})

test('nothing but hello is accepted before admission', () => {
  assert.ok(onMessage(newAttachment('hall-e3-s0', 0), state(1), 0, []).close)
})

test('states are stamped with the ticket identity, whatever the client sent', () => {
  const outcome = onMessage(joined(), state(1, 42), 0, [])
  assert.deepEqual(outcome.send, {
    to: 'others',
    message: { t: 'state', pid: ticket.pid, name: ticket.name, x: 42, vx: 0, facing: 1, look, sit: false, helm: false, cup: false, seq: 1 },
  })
  assert.equal(peerOf(outcome.attachment)?.x, 42)
})

test('a verified visitor is marked to the others, and nobody can mark themselves', () => {
  const marked = onMessage(joined(0, { ...ticket, verified: true }), state(1), 0, [])
  assert.equal(marked.send?.message.t === 'state' && marked.send.message.verified, true)
  assert.equal(peerOf(marked.attachment)?.verified, true)
  const plain = onMessage(joined(), parseClientMessage(JSON.stringify({ ...state(1), verified: true })), 0, [])
  assert.equal(peerOf(plain.attachment)?.verified, undefined)
})

test('others see only the pieces and characters in the signed own list', () => {
  const owned = { ...ticket, own: ['costume:kiki', 'bow:kiki'] }
  const dressed = { ...state(1), look: { kind: 'otter', costume: 'kiki', bow: 'kiki' } } as ClientMessage
  const outcome = onMessage(joined(0, owned), dressed, 0, [])
  assert.deepEqual(outcome.send?.message, {
    t: 'state', pid: ticket.pid, name: ticket.name, x: 1, vx: 0, facing: 1,
    look: { kind: 'bunny', costume: 'kiki', bow: 'kiki' }, sit: false, helm: false, cup: false, seq: 1,
  })
})

test('others see a top only once it is kept', () => {
  const kept = { ...ticket, own: ['costume:cardigan-red'] }
  const stacked = { ...state(1), look: { kind: 'otter', costume: 'blue-floral', bow: null }, top: 'cardigan-red' } as ClientMessage
  const shown = onMessage(joined(0, kept), stacked, 0, []).send?.message
  assert.equal(shown?.t === 'state' && shown.top, 'cardigan-red')
  const hidden = onMessage(joined(0, { ...ticket, own: [] }), stacked, 0, []).send?.message
  assert.equal(hidden?.t === 'state' ? hidden.top : 'missing', null)
})

test('free characters always pass, and unowned pieces become none', () => {
  const none = { ...ticket, own: [] }
  const dressed = { ...state(1), look: { kind: 'cat', costume: 'kiki', bow: 'kiki' } } as ClientMessage
  const outcome = onMessage(joined(0, none), dressed, 0, [])
  assert.equal(outcome.send?.message.t, 'state')
  if (outcome.send?.message.t === 'state') {
    assert.deepEqual(outcome.send.message.look, { kind: 'cat', costume: null, bow: null })
  }
})

test('out-of-order states are dropped', () => {
  const first = onMessage(joined(), state(5), 0, []).attachment
  assert.equal(onMessage(first, state(5), 100, []).send, undefined)
  assert.equal(onMessage(first, state(4), 100, []).send, undefined)
  assert.ok(onMessage(first, state(6), 100, []).send)
})

test('states beyond about six a second are dropped, and a flood closes the socket', () => {
  let attachment = joined()
  let sent = 0
  let closed = false
  for (let i = 1; i <= 200 && !closed; i++) {
    const outcome = onMessage(attachment, state(i), i, [])
    attachment = outcome.attachment
    if (outcome.send) sent++
    closed = !!outcome.close
  }
  assert.ok(sent >= 10 && sent <= 12, `sent ${sent}`)
  assert.ok(closed)
})

test('a steady 5 Hz never trips the limit', () => {
  let attachment = joined()
  for (let i = 1; i <= 300; i++) {
    const outcome = onMessage(attachment, state(i), i * 200, [])
    assert.ok(outcome.send, `message ${i}`)
    attachment = outcome.attachment
  }
})

test('a message goes to the others, tidied and stamped with the sender', () => {
  const outcome = onMessage(joined(), { t: 'say', text: '  hello   there ', seq: 1 }, 10_000, [])
  assert.deepEqual(outcome.send, { to: 'others', message: { t: 'said', pid: ticket.pid, text: 'hello there' } })
})

test('a guest hears the room but a say from a guest is refused before it can reach anyone', async () => {
  const secret = 'test-secret'
  const member = await verifyTicket(await signTicket(ticket, secret), secret)
  const guest = await verifyTicket(await signTicket(guestTicket, secret), secret)
  assert.ok(member && guest)
  const spoken = { t: 'say', text: '  hello   there ', seq: 1 } as const

  const memberSocket = joined(0, member)
  const guestSocket = joined(0, guest)
  assert.equal(memberSocket.member, true)
  assert.equal(guestSocket.member, undefined)

  assert.deepEqual(onMessage(memberSocket, spoken, 10_000, [guestSocket]).send, {
    to: 'others', message: { t: 'said', pid: ticket.pid, text: 'hello there' },
  })
  const refused = onMessage(guestSocket, spoken, 10_000, [memberSocket])
  assert.equal(refused.send, undefined)
  assert.equal(refused.attachment.saidAt, 0, 'the refusal does not use the member speech budget')
})

test('messages are spaced at least 1.5 s apart; the sender hears why one is held back', () => {
  const first = onMessage(joined(), { t: 'say', text: 'hi', seq: 1 }, 10_000, [])
  assert.deepEqual(onMessage(first.attachment, { t: 'say', text: 'again', seq: 2 }, 11_000, []).send, { to: 'self', message: { t: 'refused', reason: 'too-soon' } })
  assert.equal(onMessage(first.attachment, { t: 'say', text: 'again', seq: 2 }, 11_500, []).send?.to, 'others')
})

test('links, profanity and empty messages reach nobody but their sender, without a strike', () => {
  for (const [text, reason] of [['visit example.com', 'contact'], ['fuck this', 'blocked'], ['   ', 'empty'], ['x'.repeat(101), 'long']] as const) {
    const outcome = onMessage(joined(), { t: 'say', text, seq: 1 }, 10_000, [])
    assert.deepEqual(outcome.send, { to: 'self', message: { t: 'refused', reason } }, text)
    assert.equal(outcome.attachment.strikes, 0)
  }
})

test('a flood of messages is cut off like any other', () => {
  let attachment = joined()
  let closed = false
  for (let i = 1; i <= 200 && !closed; i++) {
    const outcome = onMessage(attachment, { t: 'say', text: 'spam', seq: i }, 10_000 + i, [])
    attachment = outcome.attachment
    closed = !!outcome.close
  }
  assert.ok(closed)
})

test('a free item goes to the first claim, and everyone hears who has it', () => {
  const outcome = onMessage(joined(), { t: 'claim', item: 'seat' }, 0, [other('someoneElse1')])
  assert.deepEqual(outcome.send, { to: 'all', message: { t: 'held', item: 'seat', pid: ticket.pid } })
  assert.deepEqual(outcome.attachment.holds, ['seat'])
})

test('a held item is refused, and only the claimant hears who has it', () => {
  const outcome = onMessage(joined(), { t: 'claim', item: 'seat' }, 0, [other('sitterPID01', ['seat'])])
  assert.deepEqual(outcome.send, { to: 'self', message: { t: 'held', item: 'seat', pid: 'sitterPID01' } })
  assert.deepEqual(outcome.attachment.holds, [])
})

test('claims settle one at a time: the second of two claimants is refused', () => {
  const a = joined(0, { ...ticket, pid: 'claimantA001' })
  const b = joined(0, { ...ticket, pid: 'claimantB001' })
  const first = onMessage(a, { t: 'claim', item: 'helm-4' }, 0, [b])
  const second = onMessage(b, { t: 'claim', item: 'helm-4' }, 0, [first.attachment])
  assert.equal(first.send?.to, 'all')
  assert.deepEqual(second.send, { to: 'self', message: { t: 'held', item: 'helm-4', pid: 'claimantA001' } })
})

test('a holder claiming again just hears it is theirs; a third hold is refused', () => {
  const seated = { ...joined(), holds: ['seat', 'helm-1'] as Attachment['holds'] }
  assert.deepEqual(onMessage(seated, { t: 'claim', item: 'seat' }, 0, []).send, { to: 'self', message: { t: 'held', item: 'seat', pid: ticket.pid } })
  const third = onMessage(seated, { t: 'claim', item: 'helm-2' }, 0, [])
  assert.equal(third.send, undefined)
  assert.deepEqual(third.attachment.holds, ['seat', 'helm-1'])
})

test('only the holder can release, and everyone hears the item is free', () => {
  const seated = { ...joined(), holds: ['seat'] as Attachment['holds'] }
  const released = onMessage(seated, { t: 'release', item: 'seat' }, 0, [])
  assert.deepEqual(released.send, { to: 'all', message: { t: 'held', item: 'seat', pid: null } })
  assert.deepEqual(released.attachment.holds, [])
  assert.equal(onMessage(joined(), { t: 'release', item: 'seat' }, 0, []).send, undefined)
})

test('a departing visitor leaves, and lets go of what they held', () => {
  assert.deepEqual(farewell({ ...joined(), holds: ['seat'] }), [
    { t: 'leave', pid: ticket.pid },
    { t: 'held', item: 'seat', pid: null },
  ])
  assert.deepEqual(farewell({ ...joined(), gone: true }), [])
  assert.deepEqual(farewell(newAttachment('hall-e3-s0', 0)), [])
})

test('holds and peers come only from visitors still in the room', () => {
  const leaving = { ...other('leavingPID01', ['seat']), gone: true }
  assert.deepEqual(holdsOf([leaving, other('wearerPID001', ['helm-2'])]), { 'helm-2': 'wearerPID001' })
  assert.equal(peerOf({ ...onMessage(joined(), state(1), 0, []).attachment, gone: true }), null)
})

test('silent sockets go stale: no hello in 5 s, or nothing heard for 15 s', () => {
  assert.equal(stale(newAttachment('atelier-s0', 0), HELLO_TIMEOUT_MS - 1), false)
  assert.equal(stale(newAttachment('atelier-s0', 0), HELLO_TIMEOUT_MS), true)
  const heard = onMessage(joined(), state(1), 1000, []).attachment
  assert.equal(stale(heard, 1000 + GHOST_MS - 1), false)
  assert.equal(stale(heard, 1000 + GHOST_MS), true)
})

test('garbage counts as a strike, and leave closes cleanly', () => {
  assert.equal(onMessage(joined(), null, 0, []).attachment.strikes, 1)
  assert.equal(onMessage(joined(), { t: 'leave' }, 0, []).close?.code, 1000)
})

test('only admitted visitors take room places, so unticketed sockets cannot fill a room', () => {
  const waiting = Array.from({ length: 8 }, () => newAttachment('atelier-s0', 0, '203.0.113.9'))
  assert.equal(roomFull(waiting, 8), false)
  const visitors = Array.from({ length: 8 }, (_, i) => other(`visitor${String(i).padStart(5, '0')}`))
  assert.equal(roomFull(visitors, 8), true)
  assert.equal(roomFull([...visitors.slice(1), { ...visitors[0], gone: true }], 8), false)
})

test('one address may hold only a few sockets waiting for their ticket', () => {
  const waiting = Array.from({ length: MAX_WAITING_PER_IP }, () => newAttachment('atelier-s0', 0, '203.0.113.9'))
  assert.equal(tooManyWaiting(waiting, '203.0.113.9'), true)
  assert.equal(tooManyWaiting(waiting, '198.51.100.7'), false)
  assert.equal(tooManyWaiting(waiting.slice(1), '203.0.113.9'), false)
  assert.equal(tooManyWaiting([...waiting.slice(1), { ...waiting[0], pid: 'admitted0001' }], '203.0.113.9'), false)
})

test('a visitor’s depth reaches the others with their state', () => {
  const outcome = onMessage(joined(), { ...state(1, 3), d: 0.5 } as ClientMessage, 0, [])
  const message = outcome.send && 'message' in outcome.send ? outcome.send.message : null
  assert.equal(message && 'd' in message ? message.d : undefined, 0.5)
})

test('a socket with no browser Origin is admitted only with a native ticket, and a native ticket once', () => {
  const native: Ticket = { ...ticket, kind: 'native' }
  assert.equal(admitted(newAttachment('hall-e3-s1', 0, '', true), ticket), null, 'a browser ticket on a native socket')
  assert.equal(admitted(newAttachment('hall-e3-s1', 0, '', true), native)?.member, true, 'a signed-in app too')
  assert.equal(admitted(newAttachment('hall-e3-s1', 0, '', true), native, true), null, 'a spent native ticket')
  // A browser socket (it sent our Origin) may still carry either kind; a native ticket is still once only.
  assert.ok(admitted(newAttachment('hall-e3-s1', 0), ticket))
  assert.equal(admitted(newAttachment('hall-e3-s1', 0), native, true), null)
})

const home = (pid: string) => ({ ...other(pid), home: 'r-abc12345' })
const ask = (to: string): ClientMessage => ({ t: 'ask', to, kind: 'visit' })

test('a visit ask reaches only the asked visitor, who must have a room', () => {
  const sent = onMessage(joined(), ask('owner-1234'), 1000, [home('owner-1234')])
  assert.deepEqual(sent.send, { to: 'pid', pid: 'owner-1234', message: { t: 'asked', from: ticket.pid, kind: 'visit' } })
  assert.deepEqual(sent.attachment.ask, { to: 'owner-1234', at: 1000, kind: 'visit' })
  // No room to visit, nobody there, or themselves: nothing goes out.
  assert.equal(onMessage(joined(), ask('owner-1234'), 1000, [other('owner-1234')]).send, undefined)
  assert.equal(onMessage(joined(), ask('nobody-1234'), 1000, [home('owner-1234')]).send, undefined)
  assert.equal(onMessage(joined(), ask(ticket.pid), 1000, [home('owner-1234')]).send, undefined)
  assert.equal(onMessage(joined(), ask('owner-1234'), 1000, [{ ...home('owner-1234'), gone: true }]).send, undefined)
})

test('guests cannot ask, and an asker has one open ask and one per target each 30 s', () => {
  const guest = onMessage(joined(0, guestTicket), ask('owner-1234'), 1000, [home('owner-1234')])
  assert.equal(guest.send, undefined)
  assert.equal(guest.close, undefined)
  const first = onMessage(joined(), ask('owner-1234'), 1000, [home('owner-1234'), home('other-12345')])
  // A second ask while the first is open is ignored, to the same visitor or another.
  assert.equal(onMessage(first.attachment, ask('owner-1234'), 2000, [home('owner-1234')]).send, undefined)
  assert.equal(onMessage(first.attachment, ask('other-12345'), 2000, [home('other-12345')]).send, undefined)
  // Answered (closed) but within 30 s: still not again; another visitor is fine.
  const { ask: _open, ...closed } = first.attachment
  assert.equal(onMessage(closed, ask('owner-1234'), 1000 + ASK_GAP_MS - 1, [home('owner-1234')]).send, undefined)
  assert.equal(onMessage(closed, ask('other-12345'), 3000, [home('other-12345')]).send?.to, 'pid')
  assert.equal(onMessage(closed, ask('owner-1234'), 1000 + ASK_GAP_MS, [home('owner-1234')]).send?.to, 'pid')
  // An open ask nobody answered is over after ASK_WAIT_MS.
  assert.equal(onMessage(first.attachment, ask('other-12345'), 1000 + ASK_WAIT_MS, [home('other-12345')]).send?.to, 'pid')
})

test('only the asked visitor answers, while the ask is open, and a yes names their own room', () => {
  const asker = onMessage(joined(), ask('owner-1234'), 1000, [home('owner-1234')]).attachment
  const owner = home('owner-1234')
  const yes = onMessage(owner, { t: 'answer', to: ticket.pid, yes: true }, 2000, [asker])
  assert.deepEqual(yes.send, { to: 'pid', pid: ticket.pid, message: { t: 'answered', from: 'owner-1234', kind: 'visit', yes: true, home: 'r-abc12345' } })
  assert.equal(yes.peer?.ask, undefined)
  assert.equal(yes.peer?.pid, ticket.pid)
  const no = onMessage(owner, { t: 'answer', to: ticket.pid, yes: false }, 2000, [asker])
  assert.deepEqual(no.send?.message, { t: 'answered', from: 'owner-1234', kind: 'visit', yes: false })
  // Someone else, a closed ask, or a late answer: ignored, and no strike.
  const stranger = onMessage(home('other-12345'), { t: 'answer', to: ticket.pid, yes: true }, 2000, [asker])
  assert.equal(stranger.send, undefined)
  assert.equal(stranger.attachment.strikes, 0)
  assert.equal(onMessage(owner, { t: 'answer', to: ticket.pid, yes: true }, 2000, [yes.peer!]).send, undefined)
  assert.equal(onMessage(owner, { t: 'answer', to: ticket.pid, yes: true }, 1000 + ASK_WAIT_MS + 1, [asker]).send, undefined)
})

// Rock, paper, scissors: the room runs the game and decides every round.
const rpsAsk = (to: string): ClientMessage => ({ t: 'ask', to, kind: 'rps' })
const pick = (round: number, choice: 'rock' | 'paper' | 'scissors'): ClientMessage => ({ t: 'rps', act: 'pick', round, choice })

/** A asks B to play and B says yes: both attachments, in a game. */
function playing(now = 1000) {
  const a0 = onMessage(joined(), rpsAsk('bee-12345678'), now, [other('bee-12345678')]).attachment
  const yes = onMessage(other('bee-12345678'), { t: 'answer', to: ticket.pid, yes: true }, now + 100, [a0])
  return { a: yes.peer!, b: yes.attachment, yes }
}

test('rock beats scissors, scissors beat paper, paper beats rock', () => {
  assert.equal(rpsOutcome('rock', 'scissors'), 'win')
  assert.equal(rpsOutcome('scissors', 'paper'), 'win')
  assert.equal(rpsOutcome('paper', 'rock'), 'win')
  assert.equal(rpsOutcome('scissors', 'rock'), 'lose')
  assert.equal(rpsOutcome('paper', 'scissors'), 'lose')
  assert.equal(rpsOutcome('rock', 'paper'), 'lose')
  for (const c of ['rock', 'paper', 'scissors'] as const) assert.equal(rpsOutcome(c, c), 'tie')
})

test('a game starts for both when the asked player says yes; both must be signed in', () => {
  const { a, b, yes } = playing()
  assert.equal(yes.send?.message.t, 'answered')
  assert.deepEqual(yes.also?.map((s) => s.message), [
    { t: 'rps', ev: 'start', with: 'bee-12345678', round: 1, score: [0, 0] },
    { t: 'rps', ev: 'start', with: ticket.pid, round: 1, score: [0, 0] },
  ])
  assert.equal(a.rps?.id, b.rps?.id)
  assert.equal(a.rps?.with, 'bee-12345678')
  assert.equal(b.rps?.with, ticket.pid)
  // A guest cannot be asked to play, and a guest who was asked cannot start one.
  const guest = { ...joined(0, { ...guestTicket, pid: 'guest-87654321' }) }
  assert.equal(onMessage(joined(), rpsAsk('guest-87654321'), 1000, [guest]).send, undefined)
  const a0 = onMessage(joined(), rpsAsk('guest-87654321'), 1000, [{ ...guest, member: true }]).attachment
  const no = onMessage(guest, { t: 'answer', to: ticket.pid, yes: true }, 1100, [a0])
  assert.equal(no.send?.message.t === 'answered' && no.send.message.yes, false)
  assert.equal(no.attachment.rps, undefined)
})

test('the room keeps a pick secret until both picked, then tells each their own side', () => {
  const { a, b } = playing()
  const first = onMessage(a, pick(1, 'rock'), 2000, [b])
  assert.equal(first.send, undefined, 'nobody hears the first pick')
  assert.equal(first.also, undefined)
  const second = onMessage(b, pick(1, 'scissors'), 2500, [first.attachment])
  assert.deepEqual(second.send?.message, { t: 'rps', ev: 'result', with: ticket.pid, round: 1, you: 'scissors', them: 'rock', outcome: 'lose', score: [0, 1] })
  assert.deepEqual(second.also?.[0], { to: 'pid', pid: ticket.pid, message: { t: 'rps', ev: 'result', with: 'bee-12345678', round: 1, you: 'rock', them: 'scissors', outcome: 'win', score: [1, 0] } })
  assert.deepEqual(second.peer?.rps?.score, [1, 0])
  assert.equal(rpsRoundKey(second.attachment.rps!), `${a.rps!.id}-1`)
})

test('only the two players can pick, and a round cannot be picked twice or replayed', () => {
  const { a, b } = playing()
  // A stranger has no game; a visitor who left ends the game for the one still there.
  const stranger = onMessage(other('cat-12345678'), pick(1, 'rock'), 2000, [a, b])
  assert.equal(stranger.send, undefined)
  const alone = onMessage(a, pick(1, 'rock'), 2000, [{ ...b, gone: true }])
  assert.deepEqual(alone.send?.message, { t: 'rps', ev: 'end', with: 'bee-12345678', why: 'gone' })
  assert.equal(alone.attachment.rps, undefined)
  // Someone else's game with the same pid pair but another id cannot move this one.
  assert.deepEqual(onMessage(a, pick(1, 'rock'), 2000, [{ ...b, rps: { ...b.rps!, id: 'otherid12345' } }]).send?.message.t, 'rps')
  // A changed pick, or a pick for another round, is ignored.
  const once = onMessage(a, pick(1, 'rock'), 2000, [b]).attachment
  assert.equal(onMessage(once, pick(1, 'paper'), 2100, [b]).attachment.rps?.pick, 'rock')
  assert.equal(onMessage(a, pick(2, 'rock'), 2000, [b]).attachment.rps?.pick, undefined)
  // After the result, the same round cannot be played again.
  const result = onMessage(b, pick(1, 'paper'), 2200, [once])
  const replay = onMessage(result.peer!, pick(1, 'scissors'), 2300, [result.attachment])
  assert.equal(replay.send, undefined)
  assert.equal(replay.peer, undefined)
})

test('play again starts the next round once both pressed it; quit or 30 s of quiet ends it for both', () => {
  const { a, b } = playing()
  const p1 = onMessage(a, pick(1, 'rock'), 2000, [b]).attachment
  const r1 = onMessage(b, pick(1, 'rock'), 2100, [p1])
  assert.equal(r1.send?.message.t === 'rps' && r1.send.message.ev === 'result' && r1.send.message.outcome, 'tie')
  let A = r1.peer!, B = r1.attachment
  const firstAgain = onMessage(A, { t: 'rps', act: 'again' }, 3000, [B])
  assert.equal(firstAgain.send, undefined, 'the first presser waits')
  A = firstAgain.attachment
  const both = onMessage(B, { t: 'rps', act: 'again' }, 3500, [A])
  assert.deepEqual(both.send?.message, { t: 'rps', ev: 'start', with: ticket.pid, round: 2, score: [0, 0] })
  assert.equal(both.also?.[0].message.t, 'rps')
  A = both.peer!; B = both.attachment
  assert.equal(A.rps?.round, 2)
  // Quit: the other hears it and both games are gone.
  const quit = onMessage(A, { t: 'rps', act: 'quit' }, 4000, [B])
  assert.deepEqual(quit.send, { to: 'pid', pid: 'bee-12345678', message: { t: 'rps', ev: 'end', with: ticket.pid, why: 'quit' } })
  assert.equal(quit.attachment.rps, undefined)
  assert.equal(quit.peer?.rps, undefined)
  // Quiet: a pick after 30 s with nothing from either ends it for both.
  const late = onMessage(A, pick(2, 'rock'), 3500 + RPS_QUIET_MS + 1, [B])
  assert.deepEqual(late.send?.message, { t: 'rps', ev: 'end', with: 'bee-12345678', why: 'quiet' })
  assert.deepEqual(late.also?.[0].message, { t: 'rps', ev: 'end', with: ticket.pid, why: 'quiet' })
})

test('a win receipt verifies only under its own key and only until it expires', async () => {
  const token = await signWin({ round: 'abcdefgh1234-3', exp: 10_000 }, 'secret')
  assert.equal(await verifyWin(token, 'secret', 5000), 'abcdefgh1234-3')
  assert.equal(await verifyWin(token, 'secret', 10_000), null)
  assert.equal(await verifyWin(token, 'other', 5000), null)
  assert.equal(await verifyTicket(token, 'secret', 5000), null, 'a receipt is not a ticket')
  const pass = await signTicket(ticket, 'secret')
  assert.equal(await verifyWin(pass, 'secret', 5000), null, 'a ticket is not a receipt')
})
