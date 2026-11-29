import assert from 'node:assert/strict'
import { test } from 'node:test'

// Set before env.ts loads, so a local .env cannot change the site origin under test.
process.env.PUBLIC_BASE_URL = 'https://museum.example'
const { isMemberMutation, isSameOriginMutation } = await import('./mutation-guard.ts')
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

test('only a well-formed bearer header carries a token', () => {
  assert.equal(bearerToken('Bearer abcdefghijklmnopqrstuvwxyz012345'), 'abcdefghijklmnopqrstuvwxyz012345')
  assert.equal(bearerToken(null), null)
  assert.equal(bearerToken('Basic abcdefghijklmnopqrstuvwxyz012345'), null)
  assert.equal(bearerToken('Bearer short'), null)
  assert.equal(bearerToken('Bearer abc def ghi jkl mno pqr'), null)
})
