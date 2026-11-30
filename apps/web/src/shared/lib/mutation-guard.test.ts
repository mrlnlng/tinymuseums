import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

// Set before env.ts loads, so a local .env cannot change the site origin under test.
process.env.PUBLIC_BASE_URL = 'https://museum.example'
const { isMemberMutation, isNativeGuest, isSameOriginMutation } = await import('./mutation-guard.ts')
const { bearerToken } = await import('./bearer.ts')

function post(headers: Record<string, string>): Request {
  return new Request('https://museum.example/api/wallet/buy', { method: 'POST', headers })
}

const JSON_TYPE = 'application/json; charset=utf-8'

test('a cross-site post is refused', () => {
  assert.equal(isSameOriginMutation(post({ origin: 'https://evil.example', 'content-type': JSON_TYPE }), true), false)
})

test('a post without an Origin is refused', () => {
  assert.equal(isSameOriginMutation(post({ 'content-type': JSON_TYPE }), true), false)
})

test('a same-origin JSON post passes', () => {
  assert.equal(isSameOriginMutation(post({ origin: 'https://museum.example', 'content-type': JSON_TYPE }), true), true)
})

test('a same-origin form or text post is refused when JSON is required', () => {
  for (const type of ['text/plain', 'application/x-www-form-urlencoded', '']) {
    assert.equal(isSameOriginMutation(post({ origin: 'https://museum.example', 'content-type': type }), true), false)
  }
})

test('a bodyless same-origin post passes when JSON is not required', () => {
  assert.equal(isSameOriginMutation(post({ origin: 'https://museum.example' }), false), true)
})

test('loopback is accepted only for the host the request was sent to', () => {
  assert.equal(isSameOriginMutation(post({ origin: 'http://localhost:3000', host: 'localhost:3000' }), false), true)
  assert.equal(isSameOriginMutation(post({ origin: 'http://localhost:3000', host: 'localhost:4000' }), false), false)
})

test('a browser member write still needs our Origin; an app write with a bearer session does not', () => {
  assert.equal(isMemberMutation(post({ 'content-type': JSON_TYPE }), true, false), false)
  assert.equal(isMemberMutation(post({ origin: 'https://evil.example', 'content-type': JSON_TYPE }), true, false), false)
  assert.equal(isMemberMutation(post({ origin: 'https://museum.example', 'content-type': JSON_TYPE }), true, false), true)
  assert.equal(isMemberMutation(post({ 'content-type': JSON_TYPE }), true, true), true)
  assert.equal(isMemberMutation(post({}), false, true), true)
  assert.equal(isMemberMutation(post({ 'content-type': 'text/plain' }), true, true), false)
})

test('a guest with no Origin is the installed app; a guest with any Origin is a browser', () => {
  assert.equal(isNativeGuest(post({ 'content-type': JSON_TYPE })), true)
  assert.equal(isNativeGuest(post({ origin: 'https://museum.example', 'content-type': JSON_TYPE })), false)
  assert.equal(isNativeGuest(post({ origin: 'https://evil.example', 'content-type': JSON_TYPE })), false)
})

test('only a well-formed bearer header carries a token', () => {
  assert.equal(bearerToken('Bearer abcdefghijklmnopqrstuvwxyz012345'), 'abcdefghijklmnopqrstuvwxyz012345')
  assert.equal(bearerToken(null), null)
  assert.equal(bearerToken('Basic abcdefghijklmnopqrstuvwxyz012345'), null)
  assert.equal(bearerToken('Bearer short'), null)
  assert.equal(bearerToken('Bearer abc def ghi jkl mno pqr'), null)
})

// Every route the Defold game writes to (contracts/INVENTORY.md). A member write must use a guard that
// lets a bearer session through without an Origin; the others are open by design or browser-only.
const API = new URL('../../app/api/', import.meta.url)
const BEARER_GUARD = /\b(memberMutation|roomEditor|checkMemberMutation)\(/
const ORIGIN_ONLY = /\b(checkMutation|isSameOriginMutation)\(/
const GAME_WRITES: Record<string, 'member' | 'open' | 'browser'> = {
  'wallet/claim': 'member',
  'wallet/buy': 'member',
  'me/name': 'member',
  'me/password': 'member',
  'me/delete': 'member',
  'me/sign-out': 'member',
  'me/slots/[name]': 'member',
  'pond/cast': 'member',
  'pond/reel': 'member',
  'pond/net': 'member',
  'pond/photos': 'member',
  'pond/photos/[id]': 'member',
  'rooms/[slug]/draft': 'member',
  'rooms/[slug]/publish': 'member',
  'rooms/[slug]/open': 'member',
  'presence/ticket': 'member',
  'rooms/home': 'open',
  guestboard: 'open',
  bugs: 'open',
  events: 'open',
  'native/token': 'open',
  'me/sign-in': 'browser',
  'me/sign-up': 'browser',
}

for (const [route, kind] of Object.entries(GAME_WRITES)) {
  test(`the game's write to /api/${route} is ${kind === 'member' ? 'open to a bearer session' : kind}`, () => {
    const source = readFileSync(new URL(`${route}/route.ts`, API), 'utf8')
    assert.equal(ORIGIN_ONLY.test(source), kind === 'browser', 'origin-only guard')
    assert.equal(BEARER_GUARD.test(source), kind === 'member', 'bearer-aware guard')
  })
}
